export const CONTRACT_NAME = "harmonia.navigation";
export const CONTRACT_VERSION = 1;
export const NAVIGATION_REQUEST_TYPE = "harmonia.navigation.request";
export const MAX_ENCODED_CONTEXT_LENGTH = 2048;

const APP_ID = /^[a-z][a-z0-9-]{0,63}$/;
const TOKEN = /^[A-Za-z][A-Za-z0-9._-]{0,63}$/;
const ENTITY_INSTANCE = /^urn:[a-z0-9][a-z0-9-]{0,31}:[A-Za-z0-9][A-Za-z0-9._~:-]{0,255}$/;
const EXTENSION_KEY = /^(?:[a-z][a-z0-9.-]*\.)+[a-z][A-Za-z0-9.-]*:[A-Za-z][A-Za-z0-9._-]{0,63}$/;
const SECRET_EXTENSION_KEY = /token|auth|secret|password|credential|recovery/i;
const SECRET_PARAMETER = /token|auth|secret|password|credential|api[-_]?key|access[-_]?key/i;
const MAX_EXTENSION_BYTES = 1024;

function requireRecord(value, label) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new TypeError(`${label} must be an object`);
    }
    return value;
}

function requireKeys(value, required, optional, label) {
    for (const key of required) {
        if (!Object.hasOwn(value, key)) throw new TypeError(`${label}.${key} is required`);
    }
    const accepted = new Set([...required, ...optional]);
    for (const key of Object.keys(value)) {
        if (!accepted.has(key)) throw new TypeError(`${label}.${key} is not supported`);
    }
}

function requireToken(value, label, pattern = TOKEN) {
    if (typeof value !== "string" || !pattern.test(value)) throw new TypeError(`${label} is invalid`);
    return value;
}

function validateEntity(input, label) {
    const entity = requireRecord(input, label);
    requireKeys(entity, ["type", "instance", "scope"], [], label);
    return {
        type: requireToken(entity.type, `${label}.type`),
        instance: requireToken(entity.instance, `${label}.instance`, ENTITY_INSTANCE),
        scope: requireToken(entity.scope, `${label}.scope`),
    };
}

function validateUi(input, label) {
    const ui = requireRecord(input, label);
    requireKeys(ui, ["page", "scope"], [], label);
    return {
        page: requireToken(ui.page, `${label}.page`),
        scope: requireToken(ui.scope, `${label}.scope`),
    };
}

function validateReturnTo(input) {
    const returnTo = requireRecord(input, "source.returnTo");
    requireKeys(returnTo, ["app", "ui"], ["entity"], "source.returnTo");
    return {
        app: requireToken(returnTo.app, "source.returnTo.app", APP_ID),
        ...(returnTo.entity === undefined ? {} : { entity: validateEntity(returnTo.entity, "source.returnTo.entity") }),
        ui: validateUi(returnTo.ui, "source.returnTo.ui"),
    };
}

function validateSource(input) {
    const source = requireRecord(input, "source");
    requireKeys(source, ["app", "ui"], ["entity", "returnTo"], "source");
    return {
        app: requireToken(source.app, "source.app", APP_ID),
        ...(source.entity === undefined ? {} : { entity: validateEntity(source.entity, "source.entity") }),
        ui: validateUi(source.ui, "source.ui"),
        ...(source.returnTo === undefined ? {} : { returnTo: validateReturnTo(source.returnTo) }),
    };
}

function validateExtensions(input) {
    const extensions = requireRecord(input, "extensions");
    const entries = Object.entries(extensions);
    if (entries.length > 16) throw new TypeError("extensions has too many entries");
    for (const [key, value] of entries) {
        if (!EXTENSION_KEY.test(key)) throw new TypeError(`extensions.${key} is not namespaced`);
        if (SECRET_EXTENSION_KEY.test(key)) throw new TypeError(`extensions.${key} may contain a credential`);
        const encoded = JSON.stringify(value);
        if (encoded === undefined || new TextEncoder().encode(encoded).byteLength > MAX_EXTENSION_BYTES) {
            throw new TypeError(`extensions.${key} exceeds the size limit`);
        }
    }
    return Object.fromEntries(entries);
}

export function validateNavigationContext(input) {
    const context = requireRecord(input, "context");
    requireKeys(context, ["contract", "version", "target", "source"], ["intent", "correlationId", "extensions"], "context");
    if (context.contract !== CONTRACT_NAME || context.version !== CONTRACT_VERSION) {
        throw new TypeError("Navigation contract name or version is unsupported");
    }

    const target = requireRecord(context.target, "target");
    requireKeys(target, ["app", "entity", "ui"], [], "target");
    const validated = {
        contract: CONTRACT_NAME,
        version: CONTRACT_VERSION,
        target: {
            app: requireToken(target.app, "target.app", APP_ID),
            entity: validateEntity(target.entity, "target.entity"),
            ui: validateUi(target.ui, "target.ui"),
        },
        source: validateSource(context.source),
    };
    if (context.intent !== undefined) validated.intent = requireToken(context.intent, "intent");
    if (context.correlationId !== undefined) {
        validated.correlationId = requireToken(context.correlationId, "correlationId", /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/);
    }
    if (context.extensions !== undefined) validated.extensions = validateExtensions(context.extensions);
    return validated;
}

function base64UrlEncode(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = "";
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value) {
    if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new TypeError("Navigation context encoding is invalid");
    const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function serializeNavigationContext(input) {
    const context = validateNavigationContext(input);
    const encoded = base64UrlEncode(JSON.stringify(context));
    if (encoded.length > MAX_ENCODED_CONTEXT_LENGTH) throw new RangeError("Navigation context exceeds the URL size limit");
    return encoded;
}

export function deserializeNavigationContext(encoded) {
    if (typeof encoded !== "string" || !encoded || encoded.length > MAX_ENCODED_CONTEXT_LENGTH) {
        throw new TypeError("Navigation context is missing or exceeds the URL size limit");
    }
    let parsed;
    try {
        parsed = JSON.parse(base64UrlDecode(encoded));
    } catch (error) {
        throw new TypeError(`Navigation context could not be decoded: ${error.message}`);
    }
    return validateNavigationContext(parsed);
}

function normalizedOrigins(origins) {
    if (!Array.isArray(origins)) throw new TypeError("Allowed endpoint origins must be an array");
    return new Set(origins.map((origin) => {
        const url = new URL(origin);
        if (!new Set(["http:", "https:"]).has(url.protocol) || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
            throw new TypeError("Allowed endpoint origins must be bare HTTP(S) origins");
        }
        return url.origin;
    }));
}

export function parseEndpointRegistry(input, allowedOrigins = []) {
    const registry = requireRecord(input, "registry");
    requireKeys(registry, ["version", "endpoints"], [], "registry");
    if (registry.version !== 1 || !Array.isArray(registry.endpoints)) throw new TypeError("Endpoint registry version or endpoints are invalid");
    const origins = normalizedOrigins(allowedOrigins);
    const endpoints = new Map();
    for (const [index, raw] of registry.endpoints.entries()) {
        const endpoint = requireRecord(raw, `endpoints[${index}]`);
        requireKeys(endpoint, ["app", "url", "transport", "pages"], ["hostsEmbedded", "available"], `endpoints[${index}]`);
        const app = requireToken(endpoint.app, `endpoints[${index}].app`, APP_ID);
        if (endpoints.has(app)) throw new TypeError(`Endpoint ${app} is duplicated`);
        const url = new URL(endpoint.url);
        if (!new Set(["http:", "https:"]).has(url.protocol) || url.username || url.password || url.hash) {
            throw new TypeError(`Endpoint ${app} must use a safe HTTP(S) URL`);
        }
        if (origins.size && !origins.has(url.origin)) throw new TypeError(`Endpoint ${app} is outside the allowed origins`);
        for (const key of url.searchParams.keys()) {
            if (SECRET_PARAMETER.test(key)) throw new TypeError(`Endpoint ${app} must not contain credentials`);
        }
        const transport = requireRecord(endpoint.transport, `endpoints[${index}].transport`);
        requireKeys(transport, ["type"], ["route"], `endpoints[${index}].transport`);
        if (transport.type !== "query" && transport.type !== "hash-route") throw new TypeError(`Endpoint ${app} has an unsupported transport`);
        if (transport.type === "hash-route") {
            requireToken(transport.route, `endpoints[${index}].transport.route`);
        } else if (transport.route !== undefined) {
            throw new TypeError(`Endpoint ${app} query transport cannot define a route`);
        }
        if (!Array.isArray(endpoint.pages) || endpoint.pages.length === 0) throw new TypeError(`Endpoint ${app} must define pages`);
        const pages = new Map();
        for (const [pageIndex, pageInput] of endpoint.pages.entries()) {
            const page = requireRecord(pageInput, `endpoints[${index}].pages[${pageIndex}]`);
            requireKeys(page, ["id", "scopes", "entityTypes"], [], `endpoints[${index}].pages[${pageIndex}]`);
            const id = requireToken(page.id, `endpoints[${index}].pages[${pageIndex}].id`);
            if (pages.has(id) || !Array.isArray(page.scopes) || !Array.isArray(page.entityTypes)) {
                throw new TypeError(`Endpoint ${app} has invalid or duplicate page ${id}`);
            }
            pages.set(id, {
                scopes: new Set(page.scopes.map((scope) => requireToken(scope, `page ${id} scope`))),
                entityTypes: new Set(page.entityTypes.map((type) => requireToken(type, `page ${id} entity type`))),
            });
        }
        if (endpoint.hostsEmbedded !== undefined && typeof endpoint.hostsEmbedded !== "boolean") throw new TypeError(`Endpoint ${app}.hostsEmbedded must be boolean`);
        if (endpoint.available !== undefined && typeof endpoint.available !== "boolean") throw new TypeError(`Endpoint ${app}.available must be boolean`);
        endpoints.set(app, {
            app,
            url: url.href,
            transport: { type: transport.type, ...(transport.route ? { route: transport.route } : {}) },
            pages,
            hostsEmbedded: endpoint.hostsEmbedded === true,
            available: endpoint.available !== false,
        });
    }
    return endpoints;
}

export function checkTarget(input, endpoint) {
    const context = validateNavigationContext(input);
    if (!endpoint || endpoint.app !== context.target.app) throw new TypeError(`Unknown navigation target: ${context.target.app}`);
    if (!endpoint.available) throw new Error(`Navigation target ${endpoint.app} is unavailable`);
    const page = endpoint.pages.get(context.target.ui.page);
    if (!page) throw new TypeError(`Unsupported page ${context.target.ui.page} for ${endpoint.app}`);
    if (!page.scopes.has(context.target.ui.scope)) throw new TypeError(`Unsupported scope ${context.target.ui.scope} for ${context.target.ui.page}`);
    if (!page.entityTypes.has(context.target.entity.type)) throw new TypeError(`Unsupported entity type ${context.target.entity.type} for ${context.target.ui.page}`);
    return context;
}

export function resolveNavigationUrl(input, endpoints) {
    const context = validateNavigationContext(input);
    const endpoint = endpoints instanceof Map ? endpoints.get(context.target.app) : undefined;
    checkTarget(context, endpoint);
    const url = new URL(endpoint.url);
    const encoded = serializeNavigationContext(context);
    if (endpoint.transport.type === "query") {
        url.searchParams.set("hnc", encoded);
    } else {
        const params = new URLSearchParams({ hnc: encoded });
        url.hash = `/${endpoint.transport.route}?${params.toString()}`;
    }
    return url.href;
}

export function buildReturnContext(input) {
    const context = validateNavigationContext(input);
    const source = {
        app: context.target.app,
        entity: context.target.entity,
        ui: context.target.ui,
        ...(context.source.returnTo ? { returnTo: context.source.returnTo } : {}),
    };
    return validateNavigationContext({
        contract: CONTRACT_NAME,
        version: CONTRACT_VERSION,
        target: {
            app: context.source.app,
            entity: context.source.entity || context.target.entity,
            ui: context.source.ui,
        },
        source,
        intent: "return",
        ...(context.correlationId ? { correlationId: context.correlationId } : {}),
    });
}

export function createNavigationRequest(input) {
    return {
        type: NAVIGATION_REQUEST_TYPE,
        version: CONTRACT_VERSION,
        context: validateNavigationContext(input),
    };
}

export function parseNavigationRequest(input) {
    const request = requireRecord(input, "navigation request");
    requireKeys(request, ["type", "version", "context"], [], "navigation request");
    if (request.type !== NAVIGATION_REQUEST_TYPE || request.version !== CONTRACT_VERSION) {
        throw new TypeError("Navigation request type or version is unsupported");
    }
    return validateNavigationContext(request.context);
}