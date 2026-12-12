import assert from "node:assert/strict";
import test from "node:test";
import {
  bindInitiatingIdentity,
  createPublicationRequest,
  createPublicationResult,
  parsePublicationRequest,
  parsePublicationResult,
} from "./collaboration-contract.js";

const operationId = "123e4567-e89b-42d3-a456-426614174000";
const publicationId = "223e4567-e89b-42d3-a456-426614174000";
const entity = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" };

function request(overrides = {}) {
  return createPublicationRequest({
    publicationId,
    operationId,
    operationVersion: 1,
    entity,
    targetRoomId: "!pump:omilia.local",
    intent: "notify",
    ...overrides,
  });
}

test("validates and freezes a minimal notification contract", () => {
  const parsed = parsePublicationRequest(request());
  assert.equal(parsed.publicationId, publicationId);
  assert.equal(parsed.intent, "notify");
  assert.equal(Object.isFrozen(parsed.entity), true);
});

test("requires user commentary only for comment intent and rejects arbitrary event fields", () => {
  assert.throws(() => request({ intent: "comment" }), /Commentary/);
  assert.equal(request({ intent: "comment", comment: "Ready for review." }).comment, "Ready for review.");
  assert.throws(() => parsePublicationRequest({ ...request(), messageType: "m.room.message" }), /unsupported fields/);
  assert.throws(() => request({ intent: "notify", comment: "unexpected" }), /must not contain/);
});

test("rejects malformed identifiers, destination, entity, and control characters", () => {
  assert.throws(() => request({ publicationId: "not-a-uuid" }), /UUID/);
  assert.throws(() => request({ targetRoomId: "#pump:omilia.local" }), /Room/);
  assert.throws(() => request({ entity: { ...entity, instance: "urn:uuid:bad" } }), /entity reference/);
  assert.throws(() => request({ intent: "comment", comment: "bad\u0000text" }), /plain-text/);
});

test("accepts both legacy server-qualified and room-version-12 hash-only Room IDs", () => {
  assert.equal(request({ targetRoomId: `!${"a".repeat(43)}` }).targetRoomId.length, 44);
  assert.throws(() => request({ targetRoomId: "#room:omilia.local" }), /Room/);
});

test("the Omilia relay binds its authenticated module profile instead of accepting widget identity", () => {
  const supplied = { ...request(), initiatingUserId: "@attacker:omilia.local" };
  const forwarded = bindInitiatingIdentity(supplied, "@testuser:omilia.local");
  assert.equal(forwarded.initiatingUserId, "@testuser:omilia.local");
  assert.throws(() => bindInitiatingIdentity(request(), "invalid"), /identity/);
});

test("validates publication result shape", () => {
  const result = createPublicationResult({ publicationId, status: "published", message: "Published to the associated Room.", eventId: "$event" });
  assert.equal(parsePublicationResult(result).eventId, "$event");
  assert.throws(() => parsePublicationResult({ ...result, arbitrary: "event" }), /malformed/);
});