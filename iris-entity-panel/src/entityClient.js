export async function fetchEntity(context, signal, fetchImplementation = globalThis.fetch) {
  const url = new URL(`/api/v1/entities/${encodeURIComponent(context.entity.instance)}`, window.location.href);
  url.searchParams.set("type", context.entity.type);
  url.searchParams.set("scope", context.entity.scope);

  const response = await fetchImplementation(url.href, {
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "application/json" },
    signal,
  });
  const payload = await response.json();
  if (!response.ok) {
    const messages = {
      403: "This simulated identity is not authorised for the requested information scope.",
      404: "No simulated entity matches this identity.",
      409: "The requested entity type does not match this identity.",
    };
    throw new Error(messages[response.status] || payload.error || `Information service returned ${response.status}`);
  }
  return payload.entity;
}

export async function fetchTasks(context, signal, fetchImplementation = globalThis.fetch) {
  const url = new URL(`/api/v1/tasks/${encodeURIComponent(context.entity.instance)}`, window.location.href);
  url.searchParams.set("type", context.entity.type);
  url.searchParams.set("scope", context.entity.scope);

  const response = await fetchImplementation(url.href, {
    cache: "no-store",
    credentials: "omit",
    headers: { Accept: "application/json" },
    signal,
  });
  const payload = await response.json();
  if (!response.ok) {
    const messages = {
      403: "This simulated identity is not authorised for the requested activity scope.",
      404: "No simulated workflow activity matches this identity.",
      409: "The requested entity type does not match this identity.",
    };
    throw new Error(messages[response.status] || payload.error || `Workflow service returned ${response.status}`);
  }
  return payload.tasks;
}