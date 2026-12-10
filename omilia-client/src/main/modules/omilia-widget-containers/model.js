const CONTAINER_TYPES = new Set(["iframe", "status-feed", "notice"]);
const SECRET_PARAMETER = /token|auth|secret|password|credential|api[-_]?key|access[-_]?key/i;
const ROOM_ALIAS = /^#[^:\s]+:\S+$/;
const ENTITY_ID = /^urn:uuid:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const ENTITY_TYPES = new Set(["device", "room"]);
const ENTITY_SCOPES = new Set(["operational", "clinical"]);

function normalizedOrigins(origins) {
    return new Set(
        (Array.isArray(origins) ? origins : [])
            .map((origin) => {
                try {
                    return new URL(origin).origin;
                } catch {
                    return null;
                }
            })
            .filter(Boolean),
    );
}

function allowedSource(value, origins) {
    if (typeof value !== "string" || value.length > 2048) return null;

    try {
        const url = new URL(value);
        if (!new Set(["http:", "https:"]).has(url.protocol)) return null;
        if (url.username || url.password || url.hash || !origins.has(url.origin)) return null;
        for (const key of url.searchParams.keys()) {
            if (SECRET_PARAMETER.test(key)) return null;
        }
        return url.href;
    } catch {
        return null;
    }
}

function normalizedContainer(input, origins) {
    if (!input || typeof input !== "object" || Array.isArray(input)) return null;

    const id = typeof input.id === "string" ? input.id.trim() : "";
    const title = typeof input.title === "string" ? input.title.trim() : "";
    const type = input.type;
    if (input.enabled !== undefined && typeof input.enabled !== "boolean") return null;
    if (!/^[a-zA-Z0-9._-]{1,80}$/.test(id) || !title || title.length > 120 || !CONTAINER_TYPES.has(type)) {
        return null;
    }

    const source = type === "notice" ? input.source : allowedSource(input.source, origins);
    if (typeof source !== "string" || !source || source.length > 2048) return null;

    let context;
    if (input.context !== undefined) {
        if (type !== "iframe" || !input.context || typeof input.context !== "object" || Array.isArray(input.context)) return null;
        const entity = input.context.entity;
        if (
            !entity ||
            typeof entity !== "object" ||
            Array.isArray(entity) ||
            !ENTITY_TYPES.has(entity.type) ||
            typeof entity.instance !== "string" ||
            !ENTITY_ID.test(entity.instance) ||
            !ENTITY_SCOPES.has(entity.scope)
        ) {
            return null;
        }
        context = { entity: { type: entity.type, instance: entity.instance, scope: entity.scope } };
    }

    const presentation = input.presentation && typeof input.presentation === "object" ? input.presentation : {};
    const height = Number.isFinite(presentation.height) ? Math.min(600, Math.max(100, presentation.height)) : 220;
    const refreshSeconds = Number.isFinite(input.refreshSeconds)
        ? Math.min(3600, Math.max(0, input.refreshSeconds))
        : 30;

    return {
        id,
        type,
        title,
        source,
        order: Number.isFinite(input.order) ? input.order : 0,
        enabled: input.enabled !== false,
        presentation: {
            collapsed: presentation.collapsed === true,
            height,
        },
        ...(context ? { context } : {}),
        refreshSeconds,
    };
}

export function parseAgoraConfiguration(input, allowedContentOrigins = []) {
    const rooms = new Map();
    const origins = normalizedOrigins(allowedContentOrigins);
    if (!input || typeof input !== "object" || !Array.isArray(input.managedRooms)) return rooms;

    for (const room of input.managedRooms) {
        if (!room || typeof room.roomAlias !== "string" || !ROOM_ALIAS.test(room.roomAlias) || rooms.has(room.roomAlias)) {
            continue;
        }

        const ids = new Set();
        const containers = (Array.isArray(room.containers) ? room.containers : [])
            .map((container) => normalizedContainer(container, origins))
            .filter((container) => {
                if (!container || !container.enabled || ids.has(container.id)) return false;
                ids.add(container.id);
                return true;
            })
            .sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));

        rooms.set(room.roomAlias, containers);
    }

    return rooms;
}

export function buildContentUrl(container, roomContext) {
    const url = new URL(container.source);
    url.searchParams.set("room_id", roomContext.roomId);
    if (roomContext.roomAlias) url.searchParams.set("room_alias", roomContext.roomAlias);
    if (container.context?.entity) {
        url.searchParams.set("context_version", "1");
        url.searchParams.set("entity_type", container.context.entity.type);
        url.searchParams.set("entity_instance", container.context.entity.instance);
        url.searchParams.set("entity_scope", container.context.entity.scope);
    }
    if (roomContext.theme === "light" || roomContext.theme === "dark") {
        url.searchParams.set("theme", roomContext.theme);
    }
    return url.href;
}

export function collapsedStateKey(roomId, containerId) {
    return `omilia.widget-containers:${encodeURIComponent(roomId)}:${encodeURIComponent(containerId)}`;
}

export function readCollapsedState(storage, roomId, container) {
    try {
        const saved = storage?.getItem(collapsedStateKey(roomId, container.id));
        if (saved === "true") return true;
        if (saved === "false") return false;
    } catch {
        // Storage can be unavailable in private browsing contexts.
    }
    return container.presentation.collapsed;
}

export function writeCollapsedState(storage, roomId, containerId, collapsed) {
    try {
        storage?.setItem(collapsedStateKey(roomId, containerId), String(Boolean(collapsed)));
    } catch {
        // Storage is a convenience; the current UI state still works without it.
    }
}