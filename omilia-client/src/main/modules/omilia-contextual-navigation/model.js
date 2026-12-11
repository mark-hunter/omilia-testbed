import {
    CONTRACT_NAME,
    CONTRACT_VERSION,
    checkTarget,
    deserializeNavigationContext,
    parseEndpointRegistry,
    resolveNavigationUrl,
    validateNavigationContext,
} from "../harmonia-navigation-contract/navigation-contract.js";

export const NAVIGATION_ROUTE = "harmonia-navigate";
export const ARRIVAL_STORAGE_KEY = "harmonia.navigation.arrival.v1";
export const SOURCE_APP = "omilia";

export function parseOmiliaNavigationLocation(location) {
    const hash = typeof location?.hash === "string" ? location.hash.replace(/^#/, "") : "";
    const separator = hash.indexOf("?");
    const route = (separator < 0 ? hash : hash.slice(0, separator)).replace(/^\//, "");
    if (route !== NAVIGATION_ROUTE) return { status: "not-navigation", context: null, reason: "" };

    const params = new URLSearchParams(separator < 0 ? "" : hash.slice(separator + 1));
    if (params.getAll("hnc").length !== 1) {
        return { status: "invalid", context: null, reason: "Navigation context must be provided exactly once" };
    }
    try {
        return { status: "valid", context: deserializeNavigationContext(params.get("hnc")), reason: "" };
    } catch (error) {
        return { status: "invalid", context: null, reason: error instanceof Error ? error.message : "Invalid navigation context" };
    }
}

export function parseNavigationContextFromSearch(search) {
    const params = new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : "");
    if (!params.has("hnc")) return { status: "missing", context: null, reason: "No contextual navigation request was provided." };
    try {
        return { status: "valid", context: deserializeNavigationContext(params.get("hnc")), reason: "" };
    } catch (error) {
        return { status: "invalid", context: null, reason: error instanceof Error ? error.message : "Invalid navigation context" };
    }
}

export function findRoomAliasForEntity(navigationByAlias, entity) {
    for (const [roomAlias, navigation] of navigationByAlias) {
        for (const configuredEntity of navigation.entities.values()) {
            if (configuredEntity.type === entity.type && configuredEntity.instance === entity.instance) return roomAlias;
        }
    }
    return null;
}

export function createRoomNavigationContext(action, source, options = {}) {
    return validateNavigationContext({
        contract: CONTRACT_NAME,
        version: CONTRACT_VERSION,
        target: action.target,
        source: options.returnTo ? { ...source, returnTo: options.returnTo } : source,
        ...(options.intent ? { intent: options.intent } : {}),
        ...(options.correlationId ? { correlationId: options.correlationId } : {}),
    });
}

export function parsePresentationEndpoints(input, allowedOrigins) {
    return parseEndpointRegistry(input, allowedOrigins);
}

export { checkTarget, resolveNavigationUrl };
