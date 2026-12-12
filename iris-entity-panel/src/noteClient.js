const INFORMATION_SERVICE_URL = import.meta.env.VITE_INFORMATION_SERVICE_URL || "http://localhost:8096";

function noteUrl(entity) {
  const url = new URL(`/api/v1/notes/${encodeURIComponent(entity.instance)}`, INFORMATION_SERVICE_URL);
  url.searchParams.set("type", entity.type);
  url.searchParams.set("scope", entity.scope);
  return url.href;
}

async function responsePayload(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Information service returned ${response.status}`);
  return payload;
}

export async function fetchNote(entity, signal, fetchImplementation = globalThis.fetch) {
  const response = await fetchImplementation(noteUrl(entity), {
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "application/json" },
    signal,
  });
  const result = await responsePayload(response);
  if (typeof result.note !== "string" || !Number.isSafeInteger(result.version) || result.version < 1) {
    throw new Error("Information service returned a malformed note");
  }
  return result;
}

export async function saveNote(entity, operation, fetchImplementation = globalThis.fetch) {
  const response = await fetchImplementation(noteUrl(entity), {
    method: "PUT",
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(operation),
  });
  const result = await responsePayload(response);
  if (typeof result.note !== "string" || !Number.isSafeInteger(result.version) || result.version < 1 || typeof result.operationId !== "string") {
    throw new Error("Information service returned a malformed save confirmation");
  }
  return result;
}