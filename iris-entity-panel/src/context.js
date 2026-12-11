export const CONTEXT_VERSION = "1";

const ENTITY_ID = /^urn:uuid:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
// Legacy Room IDs are `!opaque:server`; room version 12 IDs are `!` plus an unpadded URL-safe SHA-256 hash.
const ROOM_ID = /^!(?:[^:\s]{1,255}:\S{1,255}|[A-Za-z0-9_-]{43})$/;
const ROOM_ALIAS = /^#[^:\s]{1,255}:\S{1,255}$/;
const ENTITY_TYPES = new Set(["device", "room"]);
const ENTITY_SCOPES = new Set(["operational", "clinical"]);

export function isEmbeddedWindow() {
  return typeof window !== "undefined" && window.top !== window.self;
}

export function parseEntityContext(search, embedded = false) {
  const params = new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : "");
  const entityKeys = ["context_version", "entity_type", "entity_instance", "entity_scope"];
  const hasEntityContext = entityKeys.some((key) => params.has(key));

  if (!hasEntityContext && !params.has("room_id") && !params.has("room_alias")) {
    return { status: "missing", context: null, reason: "Choose an entity to view simulated information." };
  }

  if (
    params.get("context_version") !== CONTEXT_VERSION ||
    !ENTITY_TYPES.has(params.get("entity_type")) ||
    !ENTITY_ID.test(params.get("entity_instance") || "") ||
    !ENTITY_SCOPES.has(params.get("entity_scope"))
  ) {
    return { status: "invalid", context: null, reason: "The entity context is incomplete or invalid." };
  }

  const roomId = params.get("room_id") || "";
  const roomAlias = params.get("room_alias") || "";
  if ((embedded && !roomId) || (roomId && !ROOM_ID.test(roomId)) || (roomAlias && (!roomId || !ROOM_ALIAS.test(roomAlias)))) {
    return { status: "invalid", context: null, reason: "A valid Room identity is required for this context." };
  }

  const theme = params.get("theme");
  if (theme && theme !== "light" && theme !== "dark") {
    return { status: "invalid", context: null, reason: "The presentation hint is invalid." };
  }

  return {
    status: "valid",
    reason: "",
    context: {
      version: CONTEXT_VERSION,
      entity: {
        type: params.get("entity_type"),
        instance: params.get("entity_instance"),
        scope: params.get("entity_scope"),
      },
      room: { identity: roomId, alias: roomAlias || null },
      theme: theme || "light",
    },
  };
}