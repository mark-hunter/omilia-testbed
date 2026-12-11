import { findEntity, findTasks, getEntityType, hasEntityIdentity } from "./entity-data.mjs";

const ENTITY_ID = /^urn:uuid:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ALLOWED_ORIGINS = new Set(["null", "http://localhost:8093", "http://127.0.0.1:8093", "http://localhost:8094", "http://127.0.0.1:8094"]);
const ENTITY_TYPES = new Set(["device", "room", "location"]);
const ENTITY_SCOPES = new Set(["operational", "clinical", "organisational"]);

function apiHeaders(origin) {
  const headers = {
    "Cache-Control": "no-store",
    "Content-Type": "application/json; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  };
  if (ALLOWED_ORIGINS.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Accept";
  }
  return headers;
}

function result(status, body, origin) {
  return { status, body, headers: apiHeaders(origin) };
}

export async function handleEntityRequest(method, requestUrl, origin = "") {
  if (method === "OPTIONS") return result(204, {}, origin);
  if (method !== "GET") return result(405, { error: "Method not allowed" }, origin);

  const url = requestUrl instanceof URL ? requestUrl : new URL(requestUrl, "http://localhost");
  const match = url.pathname.match(/^\/api\/v1\/entities\/([^/]+)$/);
  if (!match) return result(404, { error: "Entity endpoint not found" }, origin);

  let identity;
  try {
    identity = decodeURIComponent(match[1]);
  } catch {
    return result(400, { error: "Malformed entity identity" }, origin);
  }
  const type = url.searchParams.get("type");
  const scope = url.searchParams.get("scope");
  if (!ENTITY_ID.test(identity) || !ENTITY_TYPES.has(type) || !ENTITY_SCOPES.has(scope)) {
    return result(400, { error: "A canonical identity, entity type, and supported scope are required" }, origin);
  }

  if (!hasEntityIdentity(identity)) return result(404, { error: "No simulated entity matches this identity" }, origin);
  if (getEntityType(identity) !== type) return result(409, { error: "Entity type does not match the canonical identity" }, origin);
  const record = findEntity(identity, scope);
  if (!record) return result(403, { error: "The simulated identity is not authorised for this information scope" }, origin);

  return result(200, { entity: { identity: record.identity, ...structuredClone(record.entity) } }, origin);
}

export async function handleTasksRequest(method, requestUrl, origin = "") {
  if (method === "OPTIONS") return result(204, {}, origin);
  if (method !== "GET") return result(405, { error: "Method not allowed" }, origin);

  const url = requestUrl instanceof URL ? requestUrl : new URL(requestUrl, "http://localhost");
  const match = url.pathname.match(/^\/api\/v1\/tasks\/([^/]+)$/);
  if (!match) return result(404, { error: "Task endpoint not found" }, origin);
  let identity;
  try {
    identity = decodeURIComponent(match[1]);
  } catch {
    return result(400, { error: "Malformed entity identity" }, origin);
  }
  const type = url.searchParams.get("type");
  const scope = url.searchParams.get("scope");
  if (!ENTITY_ID.test(identity) || !ENTITY_TYPES.has(type) || !ENTITY_SCOPES.has(scope)) {
    return result(400, { error: "A canonical identity, entity type, and supported scope are required" }, origin);
  }
  if (!hasEntityIdentity(identity)) return result(404, { error: "No simulated entity matches this identity" }, origin);
  if (getEntityType(identity) !== type) return result(409, { error: "Entity type does not match the canonical identity" }, origin);
  const resultTasks = findTasks(identity, scope);
  if (!resultTasks) return result(403, { error: "The simulated identity is not authorised for this activity scope" }, origin);
  return result(200, { tasks: structuredClone(resultTasks) }, origin);
}