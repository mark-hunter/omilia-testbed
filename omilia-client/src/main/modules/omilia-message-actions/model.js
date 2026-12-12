import { createRoomNavigationContext, parsePresentationEndpoints, resolveNavigationUrl } from "../omilia-contextual-navigation/model.js";
import { resolveIcon } from "./icons.js";

const ACTION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const ROOM_ID = /^!(?:[^:\s]{1,255}:\S{1,255}|[A-Za-z0-9_-]{43})$/;
const OPERATIONS = new Set(["acknowledge", "silence-alarm"]);
const ACTIONS_KEY = "net.fhirfactory.harmonia.message_actions";

function hasOnlyKeys(value, keys) {
    return value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((key) => keys.includes(key));
}

function parseLabel(value) {
    if (typeof value !== "string") return null;
    const label = value.trim();
    if (!label || label.length > 64 || /[<>\u0000-\u001f]/.test(label)) return null;
    return label;
}

export function parseMessageActions(content, sender, trustedSenders) {
    if (!Array.isArray(trustedSenders) || !trustedSenders.includes(sender)) return [];
    const descriptor = content?.[ACTIONS_KEY];
    if (!hasOnlyKeys(descriptor, ["version", "actions"]) || ![1, 2].includes(descriptor.version) ||
        !Array.isArray(descriptor.actions) || descriptor.actions.length < 1 || descriptor.actions.length > 3) return [];

    const version = descriptor.version;
    const ids = new Set();
    const parsed = [];
    for (const raw of descriptor.actions) {
        if (!raw || typeof raw !== "object" || !ACTION_ID.test(raw.id || "") || ids.has(raw.id)) return [];
        const label = parseLabel(raw.label);
        if (!label) return [];
        ids.add(raw.id);
        const iconKeys = version === 2 ? ["icon"] : [];
        const icon = version === 2 && resolveIcon(raw.icon) ? raw.icon : undefined;
        if (raw.kind === "execute" && hasOnlyKeys(raw, ["id", "kind", "label", "operation", ...iconKeys]) && OPERATIONS.has(raw.operation)) {
            parsed.push({ id: raw.id, kind: raw.kind, label, operation: raw.operation, ...(icon ? { icon } : {}) });
            continue;
        }
        if (raw.kind === "navigate" && hasOnlyKeys(raw, ["id", "kind", "label", "target", ...iconKeys])) {
            if (raw.target && hasOnlyKeys(raw.target, ["roomId"]) && ROOM_ID.test(raw.target.roomId || "")) {
                parsed.push({ id: raw.id, kind: raw.kind, label, target: { roomId: raw.target.roomId }, ...(icon ? { icon } : {}) });
                continue;
            }
            try {
                const source = {
                    app: "omilia",
                    entity: raw.target?.entity,
                    ui: { page: "collaboration-room", scope: "timeline" },
                };
                const context = createRoomNavigationContext({ target: raw.target }, source, { intent: "inspect" });
                parsed.push({ id: raw.id, kind: raw.kind, label, target: raw.target, context, ...(icon ? { icon } : {}) });
                continue;
            } catch {
                return [];
            }
        }
        if (version === 2 && raw.kind === "link" && hasOnlyKeys(raw, ["id", "kind", "label", "url", "icon"])) {
            const url = parseExternalUrl(raw.url);
            if (!url) return [];
            parsed.push({ id: raw.id, kind: raw.kind, label, url, icon: resolveIcon(raw.icon) ? raw.icon : "pop-out" });
            continue;
        }
        return [];
    }
    return parsed;
}

function parseExternalUrl(value) {
    if (typeof value !== "string" || !value || value.length > 2048 || value !== value.trim()) return null;
    try {
        const url = new URL(value);
        if (url.protocol !== "https:" || url.username || url.password) return null;
        return url.href;
    } catch {
        return null;
    }
}

export function buildExecuteRequest(action, roomId, eventId) {
    if (!action || action.kind !== "execute" || !ACTION_ID.test(action.id || "") || !ROOM_ID.test(roomId || "") ||
        typeof eventId !== "string" || !eventId.startsWith("$") || eventId.length > 255) {
        throw new TypeError("A valid message action and event context are required");
    }
    return { actionId: action.id, roomId, eventId };
}

export function resolveNavigationAction(action, endpointRegistry) {
    if (!action || action.kind !== "navigate") throw new TypeError("A navigation action is required");
    if (action.target?.roomId) return { type: "room", roomId: action.target.roomId };
    return { type: "url", url: resolveNavigationUrl(action.context, endpointRegistry) };
}

export function parseMessageActionEndpoints(input, allowedOrigins) {
    return parsePresentationEndpoints(input, allowedOrigins);
}

export function mapActionOutcome(status, body) {
    if (status >= 200 && status < 300 && body?.status === "completed") {
        return { status: "success", message: typeof body.message === "string" ? body.message : "Action completed." };
    }
    const messages = {
        action_expired: "This message action has expired.",
        action_unavailable: "This message action is no longer available.",
        action_already_completed: "This message action has already been completed.",
        action_context_mismatch: "This action does not match the selected message.",
        action_not_authorized: "Themis denied this operation.",
        room_membership_required: "Join this Room before using the action.",
        invalid_openid_token: "Element could not provide a valid identity token.",
        invalid_openid_identity: "The homeserver identity could not be verified.",
    };
    return {
        status: "error",
        message: messages[body?.code] || (typeof body?.message === "string" ? body.message : "Agora could not complete this action."),
    };
}