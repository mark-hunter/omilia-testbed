import {
  CONTRACT_NAME,
  CONTRACT_VERSION,
  buildReturnContext,
  checkTarget,
  createNavigationRequest,
  deserializeNavigationContext,
  parseEndpointRegistry,
  resolveNavigationUrl,
  serializeNavigationContext,
  validateNavigationContext,
} from "../../harmonia-navigation-contract/navigation-contract.js";

export const PRESENTATION_REGISTRY_URL = "http://localhost:8091/presentation-endpoints.json";
export const ALLOWED_PRESENTATION_ORIGINS = [
  "http://localhost:8080",
  "http://localhost:8093",
  "http://localhost:8094",
];

export function parseNavigationContext(search) {
  const params = new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : "");
  if (!params.has("hnc")) return { status: "missing", context: null, reason: "" };
  if (params.getAll("hnc").length !== 1) return { status: "invalid", context: null, reason: "Navigation context must be provided exactly once" };
  try {
    return { status: "valid", context: deserializeNavigationContext(params.get("hnc")), reason: "" };
  } catch (error) {
    return { status: "invalid", context: null, reason: error instanceof Error ? error.message : "Invalid navigation context" };
  }
}

export async function loadPresentationEndpoints(fetchImplementation = globalThis.fetch) {
  try {
    const response = await fetchImplementation(PRESENTATION_REGISTRY_URL, {
      cache: "no-store",
      credentials: "omit",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Presentation registry returned ${response.status}`);
    return parseEndpointRegistry(await response.json(), ALLOWED_PRESENTATION_ORIGINS);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Unknown registry error";
    throw new Error(`Presentation registry is unavailable (${reason})`, { cause: error });
  }
}

export function appForOrigin(endpoints, origin) {
  for (const [app, endpoint] of endpoints) {
    if (new URL(endpoint.url).origin === origin) return app;
  }
  return null;
}

export function sourcePresentationFor(endpoints, app, page, scope) {
  const endpoint = endpoints.get(app);
  if (!endpoint) throw new TypeError("This presentation is not registered for contextual navigation");
  const presentation = endpoint.pages.get(page);
  if (presentation?.scopes.has(scope)) return { page, scope };
  const [fallbackPage, fallback] = endpoint.pages.entries().next().value || [];
  const fallbackScope = fallback?.scopes.values().next().value;
  if (!fallbackPage || !fallbackScope) throw new TypeError("This presentation has no registered source page");
  return { page: fallbackPage, scope: fallbackScope };
}

export function originForLocation(location) {
  try {
    return new URL(location.href).origin;
  } catch {
    return null;
  }
}

export function createPresentationContext(target, source, options = {}) {
  return validateNavigationContext({
    contract: CONTRACT_NAME,
    version: CONTRACT_VERSION,
    target,
    source,
    ...(options.intent ? { intent: options.intent } : {}),
    ...(options.correlationId ? { correlationId: options.correlationId } : {}),
    ...(options.extensions ? { extensions: options.extensions } : {}),
  });
}

export function buildSourceContext(context) {
  return {
    version: "1",
    entity: context.entity,
    room: context.room || { identity: "", alias: null },
    theme: context.theme || "light",
  };
}

export function validatePageContext(input, endpoints, currentLocation) {
  const context = validateNavigationContext(input);
  const currentOrigin = typeof currentLocation === "string" ? currentLocation : originForLocation(currentLocation);
  const currentApp = appForOrigin(endpoints, currentOrigin);
  if (!currentApp || currentApp !== context.target.app) throw new TypeError("Navigation context targets a different presentation endpoint");
  checkTarget(context, endpoints.get(currentApp));
  return context;
}

export function serializeScopeChange(context, scope) {
  const updated = validateNavigationContext({
    ...context,
    target: { ...context.target, ui: { ...context.target.ui, scope } },
  });
  return serializeNavigationContext(updated);
}

export function returnUrl(context, endpoints) {
  return resolveNavigationUrl(buildReturnContext(context), endpoints);
}

export function hostOriginForEmbedding(search, endpoints) {
  const supplied = new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : "").get("host_origin");
  const omilia = endpoints.get("omilia");
  if (!supplied || !omilia) return null;
  try {
    const url = new URL(supplied);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.origin !== supplied) return null;
    return url.origin === new URL(omilia.url).origin ? url.origin : null;
  } catch {
    return null;
  }
}

export function navigateWithContext(context, endpoints, options = {}) {
  const validated = validateNavigationContext(context);
  if (options.embedded) {
    const hostOrigin = options.hostOrigin;
    if (!hostOrigin || hostOrigin !== hostOriginForEmbedding(`?host_origin=${encodeURIComponent(hostOrigin)}`, endpoints)) {
      throw new TypeError("The embedding host is not an allowed Omilia origin");
    }
    options.parentWindow.postMessage(createNavigationRequest(validated), hostOrigin);
    return { transport: "postMessage" };
  }
  const url = resolveNavigationUrl(validated, endpoints);
  options.location.assign(url);
  return { transport: "url", url };
}
