import {
    buildExecuteRequest,
    mapActionOutcome,
    parseMessageActionEndpoints,
    parseMessageActions,
    resolveNavigationAction,
} from "./model.js";
import { resolveIcon } from "./icons.js";

const React = window.React;
const CONFIG_KEY = "net.fhirfactory.harmonia.omilia-message-actions";

function eventContent(event) {
    return event?.getContent?.() || event?.content || {};
}

function eventSender(event) {
    return event?.getSender?.() || event?.sender || "";
}

function eventType(event) {
    return event?.getType?.() || event?.type || "";
}

function eventContext(event) {
    return {
        roomId: event?.getRoomId?.() || event?.room_id || event?.roomId || "",
        eventId: event?.getId?.() || event?.event_id || event?.eventId || "",
    };
}

function safeActionEndpoint(value) {
    if (typeof value !== "string") throw new Error("Agora message action endpoint is not configured");
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) {
        throw new Error("Agora message action endpoint is not a safe HTTP URL");
    }
    return url.href;
}

function renderIcon(identifier, size = 20) {
    const icon = resolveIcon(identifier);
    if (!icon) return null;
    return React.createElement(
        "svg",
        {
            "aria-hidden": true,
            focusable: false,
            viewBox: icon.viewBox,
            width: size,
            height: size,
            style: { display: "block", flexShrink: 0, pointerEvents: "none" },
        },
        ...icon.paths.map((path, index) => React.createElement("path", { key: index, ...path })),
    );
}

const actionButtonStyle = {
    display: "inline-flex",
    alignItems: "center",
    gap: "6px",
    color: "var(--cpd-color-text-primary, inherit)",
    background: "transparent",
    border: "1px solid var(--cpd-color-border-interactive, currentColor)",
    borderRadius: "4px",
    padding: "4px 8px",
    font: "inherit",
    cursor: "pointer",
};

const actionLinkStyle = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "32px",
    height: "32px",
    color: "var(--cpd-color-text-primary, inherit)",
    textDecoration: "none",
};

class MessageActionControls extends React.Component {
    state = { busyIds: new Set(), outcomes: new Map() };

    async select(action) {
        if (this.state.busyIds.has(action.id)) return;
        this.setState((state) => ({ busyIds: new Set(state.busyIds).add(action.id) }));
        try {
            if (action.kind === "navigate") {
                this.props.module.navigate(action);
                return;
            }
            const outcome = await this.props.module.execute(action, this.props.context);
            this.setOutcome(action.id, outcome);
        } catch (error) {
            this.setOutcome(action.id, { status: "error", message: error instanceof Error ? error.message : "Unable to use this action." });
        } finally {
            this.setState((state) => {
                const busyIds = new Set(state.busyIds);
                busyIds.delete(action.id);
                return { busyIds };
            });
        }
    }

    setOutcome(actionId, outcome) {
        this.setState((state) => ({ outcomes: new Map(state.outcomes).set(actionId, outcome) }));
    }

    render() {
        const { actions, originalComponent } = this.props;
        return React.createElement(
            "div",
            { className: "mx_OmiliaMessageActions" },
            originalComponent?.(),
            React.createElement(
                "div",
                { className: "mx_OmiliaMessageActions_controls", role: "group", "aria-label": "Message actions" },
                ...actions.map((action) => {
                    const outcome = this.state.outcomes.get(action.id);
                    const control = action.kind === "link"
                        ? React.createElement("a", {
                            href: action.url,
                            target: "_blank",
                            rel: "noopener noreferrer",
                            "aria-label": action.label,
                            title: action.label,
                            style: actionLinkStyle,
                        }, renderIcon(action.icon, 22))
                        : React.createElement("button", {
                            type: "button",
                            disabled: this.state.busyIds.has(action.id),
                            onClick: () => this.select(action),
                            style: actionButtonStyle,
                        }, renderIcon(action.icon), this.state.busyIds.has(action.id) ? "Working…" : action.label);
                    return React.createElement(
                        "span",
                        { key: action.id, className: "mx_OmiliaMessageActions_item" },
                        control,
                        outcome && React.createElement("span", {
                            role: outcome.status === "success" ? "status" : "alert",
                            className: "mx_OmiliaMessageActions_outcome",
                            style: { display: "inline-flex", alignItems: "center", gap: "4px", marginInlineStart: "6px" },
                        }, renderIcon(outcome.status === "success" ? "check" : "warning"), outcome.message),
                    );
                }),
            ),
        );
    }
}

export default class OmiliaMessageActionsModule {
    static moduleApiVersion = "^2.5.0";

    constructor(api) {
        this.api = api;
        this.config = api.config.get()[CONFIG_KEY] || {};
        this.trustedSenders = Array.isArray(this.config.trustedSenders)
            ? this.config.trustedSenders.filter((sender) => typeof sender === "string")
            : [];
        this.endpoints = null;
        this.endpointPromise = null;
        this.endpointError = null;
    }

    async load() {
        this.api.customComponents?.registerMessageRenderer(
            (event) => eventType(event) === "m.room.message" &&
                parseMessageActions(eventContent(event), eventSender(event), this.trustedSenders).length > 0,
            (props, originalComponent) => {
                const event = props.mxEvent;
                const actions = parseMessageActions(eventContent(event), eventSender(event), this.trustedSenders);
                if (!actions.length) return originalComponent?.();
                return React.createElement(MessageActionControls, {
                    module: this,
                    actions,
                    context: eventContext(event),
                    originalComponent,
                });
            },
            { allowEditingEvent: false },
        );
        this.endpointPromise = this.loadEndpoints();
        await this.endpointPromise;
    }

    async loadEndpoints() {
        const endpointUrl = this.config.presentationEndpointsUrl;
        if (typeof endpointUrl !== "string") {
            this.endpointError = new Error("Presentation endpoints are not configured");
            return;
        }
        try {
            const response = await fetch(endpointUrl, { cache: "no-store", credentials: "omit", headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error(`Presentation endpoints returned ${response.status}`);
            this.endpoints = parseMessageActionEndpoints(await response.json(), this.config.allowedEndpointOrigins || []);
        } catch (error) {
            this.endpointError = error instanceof Error ? error : new Error("Presentation endpoints are unavailable");
        }
    }

    navigate(action) {
        if (action.target?.roomId) {
            if (typeof this.api.navigation?.openRoom !== "function") throw new Error("Element Room navigation is unavailable");
            this.api.navigation.openRoom(action.target.roomId);
            return;
        }
        if (this.endpointError) throw this.endpointError;
        if (!this.endpoints) throw new Error("Presentation endpoints are unavailable");
        const navigation = resolveNavigationAction(action, this.endpoints);
        window.location.assign(navigation.url);
    }

    async execute(action, context) {
        if (typeof this.api.client?.requestOpenIdToken !== "function") throw new Error("This Element build cannot request a Matrix OpenID token");
        const endpoint = safeActionEndpoint(this.config.agoraMessageActionUrl);
        const token = await this.api.client.requestOpenIdToken();
        if (typeof token !== "string" || !token) throw new Error("Element did not provide a Matrix OpenID token");
        const body = buildExecuteRequest(action, context.roomId, context.eventId);
        const response = await fetch(endpoint, {
            method: "POST",
            cache: "no-store",
            credentials: "omit",
            headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify(body),
        });
        let responseBody = null;
        try {
            responseBody = await response.json();
        } catch {
            responseBody = null;
        }
        return mapActionOutcome(response.status, responseBody);
    }
}