import assert from "node:assert/strict";
import test from "node:test";

import { getAttentionRoomIds, getStatusPresentation, parseEntityState } from "./model.js";

const validEntity = {
    entityType: "device",
    entityId: "urn:uuid:3f8f6d54-0bce-4a2d-b1ef-8a592e81dd33",
    status: "warning",
};

test("parses valid entity metadata and ignores unrelated fields", () => {
    assert.deepEqual(parseEntityState({ ...validEntity, extension: true }), validEntity);
});

test("rejects malformed, non-canonical, and unknown entity metadata", () => {
    assert.equal(parseEntityState(null), null);
    assert.equal(parseEntityState({ ...validEntity, entityId: "device-17" }), null);
    assert.equal(parseEntityState({ ...validEntity, entityType: "unknown" }), null);
    assert.equal(parseEntityState({ ...validEntity, status: "offline" }), null);
});

test("selects warning and alarm rooms but not normal or invalid rooms", () => {
    const selected = getAttentionRoomIds([
        { id: "!warning:omilia.local", entity: validEntity },
        { id: "!alarm:omilia.local", entity: { ...validEntity, status: "alarm" } },
        { id: "!normal:omilia.local", entity: { ...validEntity, status: "normal" } },
        { id: "!invalid:omilia.local", entity: { ...validEntity, status: "unknown" } },
    ]);
    assert.deepEqual(selected, new Set(["!warning:omilia.local", "!alarm:omilia.local"]));
});

test("deduplicates one room visible through multiple navigation paths", () => {
    const room = { id: "!shared:omilia.local", entity: validEntity };
    assert.deepEqual(getAttentionRoomIds([room, room]), new Set([room.id]));
});

test("maps known statuses to presentation and leaves unknown statuses unmapped", () => {
    assert.equal(getStatusPresentation("warning").label, "Warning");
    assert.equal(getStatusPresentation("alarm").color, "#b42318");
    assert.equal(getStatusPresentation("offline"), undefined);
});