export const CONTRACT_NAME = "harmonia.collaboration-publication";
export const CONTRACT_VERSION = "1";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ENTITY_ID = /^urn:uuid:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ROOM_ID = /^!(?:[^:\s]{1,255}:\S{1,255}|[A-Za-z0-9_-]{43})$/;
const USER_ID = /^@[A-Za-z0-9._=/-]{1,255}:[A-Za-z0-9.-]{1,255}$/;
const ENTITY_TYPES = new Set(["device", "room"]);
const SCOPES = new Set(["operational", "clinical", "organisational"]);
const REQUEST_KEYS = new Set([
  "contract",
  "version",
  "publicationId",
  "operationId",
  "operationVersion",
  "entity",
  "targetRoomId",
  "intent",
  "comment",
  "initiatingUserId",
]);

function plainObject(input) {
  return input !== null && typeof input === "object" && !Array.isArray(input);
}

function safeText(value, maxLength) {
  return typeof value === "string" && value.length <= maxLength && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
}

export function parsePublicationRequest(input) {
  if (!plainObject(input) || Object.keys(input).some((key) => !REQUEST_KEYS.has(key))) {
    throw new TypeError("Publication request contains unsupported fields");
  }
  if (input.contract !== CONTRACT_NAME || input.version !== CONTRACT_VERSION) {
    throw new TypeError("Unsupported collaboration publication contract");
  }
  if (!UUID.test(input.publicationId || "") || !UUID.test(input.operationId || "")) {
    throw new TypeError("Publication and operation IDs must be UUIDs");
  }
  if (!Number.isSafeInteger(input.operationVersion) || input.operationVersion < 1) {
    throw new TypeError("A committed operation version is required");
  }
  if (!plainObject(input.entity) || Object.keys(input.entity).some((key) => !["type", "instance", "scope"].includes(key))) {
    throw new TypeError("A canonical entity reference is required");
  }
  if (!ENTITY_TYPES.has(input.entity.type) || !ENTITY_ID.test(input.entity.instance || "") || !SCOPES.has(input.entity.scope)) {
    throw new TypeError("The canonical entity reference is invalid");
  }
  if (!ROOM_ID.test(input.targetRoomId || "")) throw new TypeError("A valid target Room is required");
  if (input.intent !== "notify" && input.intent !== "comment") throw new TypeError("Publication intent must be notify or comment");
  if (input.intent === "comment") {
    if (!safeText(input.comment, 500) || !input.comment.trim()) throw new TypeError("Commentary must contain 1 to 500 plain-text characters");
  } else if (input.comment !== undefined) {
    throw new TypeError("Notifications must not contain user commentary");
  }
  if (input.initiatingUserId !== undefined && !USER_ID.test(input.initiatingUserId)) {
    throw new TypeError("The initiating identity is invalid");
  }

  return Object.freeze({
    contract: CONTRACT_NAME,
    version: CONTRACT_VERSION,
    publicationId: input.publicationId.toLowerCase(),
    operationId: input.operationId.toLowerCase(),
    operationVersion: input.operationVersion,
    entity: Object.freeze({ type: input.entity.type, instance: input.entity.instance.toLowerCase(), scope: input.entity.scope }),
    targetRoomId: input.targetRoomId,
    intent: input.intent,
    ...(input.comment !== undefined ? { comment: input.comment.trim() } : {}),
    ...(input.initiatingUserId !== undefined ? { initiatingUserId: input.initiatingUserId } : {}),
  });
}

export function createPublicationRequest(input) {
  return parsePublicationRequest({ contract: CONTRACT_NAME, version: CONTRACT_VERSION, ...input });
}

export function bindInitiatingIdentity(request, initiatingUserId) {
  const parsed = parsePublicationRequest(request);
  if (!USER_ID.test(initiatingUserId || "")) throw new TypeError("Authenticated Omilia identity is unavailable");
  return parsePublicationRequest({ ...parsed, initiatingUserId });
}

export function parsePublicationResult(input) {
  if (!plainObject(input) || input.contract !== CONTRACT_NAME || input.version !== CONTRACT_VERSION) {
    throw new TypeError("Unsupported collaboration publication result");
  }
  const allowed = new Set(["contract", "version", "publicationId", "status", "message", "eventId"]);
  if (Object.keys(input).some((key) => !allowed.has(key)) || !UUID.test(input.publicationId || "")) {
    throw new TypeError("Publication result is malformed");
  }
  if (!["published", "denied", "failed", "conflict"].includes(input.status)) throw new TypeError("Publication result status is invalid");
  if (!safeText(input.message, 240) || !input.message.trim()) throw new TypeError("Publication result message is required");
  if (input.eventId !== undefined && (typeof input.eventId !== "string" || input.eventId.length > 255 || !input.eventId.startsWith("$"))) {
    throw new TypeError("Publication event ID is invalid");
  }
  return Object.freeze({
    contract: CONTRACT_NAME,
    version: CONTRACT_VERSION,
    publicationId: input.publicationId.toLowerCase(),
    status: input.status,
    message: input.message,
    ...(input.eventId ? { eventId: input.eventId } : {}),
  });
}

export function createPublicationResult(input) {
  return parsePublicationResult({ contract: CONTRACT_NAME, version: CONTRACT_VERSION, ...input });
}