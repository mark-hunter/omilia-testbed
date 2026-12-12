import assert from "node:assert/strict";
import test from "node:test";
import { deserializeNavigationContext } from "../harmonia-navigation-contract/navigation-contract.js";

globalThis.window = {
    React: {
        Component: class {
            constructor(props) { this.props = props; }
            setState(update) { this.state = { ...this.state, ...(typeof update === "function" ? update(this.state) : update) }; }
        },
        createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    },
    location: { assigned: null, assign(url) { this.assigned = url; } },
};

const { default: OmiliaMessageActionsModule } = await import("./index.js");
const actionId = "123e4567-e89b-42d3-a456-426614174000";
const endpointRegistry = {
    version: 1,
    endpoints: [
        { app: "omilia", url: "http://localhost:8080/", transport: { type: "hash-route", route: "harmonia-navigate" }, pages: [{ id: "collaboration-room", scopes: ["timeline"], entityTypes: ["device"] }] },
        { app: "iris-entity-panel", url: "http://localhost:8093/", transport: { type: "query" }, pages: [{ id: "entity-overview", scopes: ["attributes"], entityTypes: ["device"] }] },
    ],
};
const event = {
    type: "m.room.message",
    sender: "@agora-publisher:omilia.local",
    room_id: "!pump:omilia.local",
    event_id: "$rich-event",
    content: {
        body: "A structured message",
        "net.fhirfactory.harmonia.message_actions": {
            version: 1,
            actions: [
                { id: actionId, kind: "navigate", label: "Open Iris context", target: { app: "iris-entity-panel", entity: { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" }, ui: { page: "entity-overview", scope: "attributes" } } },
                { id: "223e4567-e89b-42d3-a456-426614174000", kind: "execute", label: "Acknowledge", operation: "acknowledge" },
            ],
        },
    },
    getType() { return this.type; },
    getSender() { return this.sender; },
    getContent() { return this.content; },
    getRoomId() { return this.room_id; },
    getId() { return this.event_id; },
};

function makeModule() {
    const calls = { renderer: null, opened: [], requestedTokens: 0 };
    const api = {
        config: {
            get: () => ({
                "net.fhirfactory.harmonia.omilia-message-actions": {
                    trustedSenders: ["@agora-publisher:omilia.local"],
                    agoraMessageActionUrl: "http://localhost:8095/api/v1/message-actions/execute",
                    presentationEndpointsUrl: "http://localhost:8091/presentation-endpoints.json",
                    allowedEndpointOrigins: ["http://localhost:8080", "http://localhost:8093"],
                },
            }),
        },
        customComponents: { registerMessageRenderer: (filter, renderer, hints) => (calls.renderer = { filter, renderer, hints }) },
        navigation: { openRoom: (roomId) => calls.opened.push(roomId) },
        client: { requestOpenIdToken: async () => { calls.requestedTokens++; return "openid-token"; } },
    };
    return { module: new OmiliaMessageActionsModule(api), calls };
}

function findElements(node, type, results = []) {
    if (!node || typeof node !== "object") return results;
    if (node.type === type) results.push(node);
    for (const child of node.children || []) findElements(child, type, results);
    return results;
}

test("registers controls only for trusted action messages and preserves Element's original component", async () => {
    const originalFetch = globalThis.fetch;
    let fetches = 0;
    globalThis.fetch = async () => { fetches++; throw new Error("render must not fetch"); };
    const { module, calls } = makeModule();
    try {
        await module.load();
        fetches = 0;
        assert.equal(calls.renderer.filter(event), true);
        assert.equal(calls.renderer.filter({ ...event, sender: "@intruder:omilia.local" }), false);
        const original = () => ({ type: "original-message", props: {}, children: [] });
        const element = calls.renderer.renderer({ mxEvent: event }, original);
        const component = new element.type(element.props);
        const output = component.render();
        assert.equal(output.children[0].type, "original-message");
        assert.equal(findElements(output, "button").length, 2);
        assert.equal(fetches, 0);
        assert.equal(calls.requestedTokens, 0);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("navigates through the E6 contract when a NAVIGATE control is selected", async () => {
    const { module, calls } = makeModule();
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: true, json: async () => endpointRegistry });
    try {
        await module.load();
    } finally {
        globalThis.fetch = originalFetch;
    }
    const actions = calls;
    const element = calls.renderer.renderer({ mxEvent: event }, () => null);
    const component = new element.type(element.props);
    const button = findElements(component.render(), "button")[0];
    await button.props.onClick();
    const url = new URL(window.location.assigned);
    assert.equal(url.origin, "http://localhost:8093");
    assert.equal(deserializeNavigationContext(url.searchParams.get("hnc")).source.app, "omilia");
    assert.deepEqual(actions.opened, []);
});

test("requests the OpenID token and invokes EXECUTE only after selecting the button", async () => {
    const originalFetch = globalThis.fetch;
    const requests = [];
    globalThis.fetch = async (url, options = {}) => {
        if (options.method !== "POST") return { ok: true, json: async () => endpointRegistry };
        requests.push({ url, options });
        return { status: 200, json: async () => ({ status: "completed", message: "Acknowledged." }) };
    };
    const { module, calls } = makeModule();
    try {
        await module.load();
        const execute = event.content["net.fhirfactory.harmonia.message_actions"].actions[1];
        assert.equal(calls.requestedTokens, 0);
        const element = calls.renderer.renderer({ mxEvent: event }, () => null);
        const component = new element.type(element.props);
        const button = findElements(component.render(), "button")[1];
        await button.props.onClick();
        assert.equal(calls.requestedTokens, 1);
        assert.equal(requests[0].options.headers.Authorization, "Bearer openid-token");
        assert.deepEqual(JSON.parse(requests[0].options.body), {
            actionId: execute.id,
            roomId: event.room_id,
            eventId: event.event_id,
        });
        const status = findElements(component.render(), "span").find((node) => node.props.role === "status");
        assert.ok(status);
        assert.equal(status.children[0].type, "svg");
        assert.match(status.children[1], /Acknowledged/);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("renders allowlisted inline icons while retaining visible action labels", async () => {
    const v2Event = { ...event, content: { ...event.content, "net.fhirfactory.harmonia.message_actions": structuredClone(event.content["net.fhirfactory.harmonia.message_actions"]) } };
    v2Event.content["net.fhirfactory.harmonia.message_actions"].version = 2;
    v2Event.content["net.fhirfactory.harmonia.message_actions"].actions[0].icon = "pop-out";
    v2Event.content["net.fhirfactory.harmonia.message_actions"].actions[1].icon = "check";
    const { module, calls } = makeModule();
    await module.load();
    const element = calls.renderer.renderer({ mxEvent: v2Event }, () => null);
    const component = new element.type(element.props);
    const output = component.render();
    const buttons = findElements(output, "button");
    assert.equal(buttons[0].children[0].type, "svg");
    assert.equal(buttons[0].children[0].props["aria-hidden"], true);
    assert.equal(buttons[0].children[1], "Open Iris context");
    assert.equal(buttons[1].children[0].type, "svg");
});

test("does not render SVG for an unsupported v2 icon identifier", async () => {
    const invalidIconEvent = { ...event, content: { ...event.content, "net.fhirfactory.harmonia.message_actions": structuredClone(event.content["net.fhirfactory.harmonia.message_actions"]) } };
    invalidIconEvent.content["net.fhirfactory.harmonia.message_actions"].version = 2;
    invalidIconEvent.content["net.fhirfactory.harmonia.message_actions"].actions[0].icon = "https://untrusted.example/icon.svg";
    const { module, calls } = makeModule();
    await module.load();
    const element = calls.renderer.renderer({ mxEvent: invalidIconEvent }, () => null);
    const component = new element.type(element.props);
    const button = findElements(component.render(), "button")[0];
    assert.deepEqual(findElements(button, "svg"), []);
    assert.ok(button.children.includes("Open Iris context"));
});

test("renders a validated icon-only external link with accessible new-tab behavior", async () => {
    const linkEvent = { ...event, content: { ...event.content } };
    linkEvent.content["net.fhirfactory.harmonia.message_actions"] = {
        version: 2,
        actions: [{ id: actionId, kind: "link", label: "Open Sydney Morning Herald", url: "https://smh.com.au", icon: "newspaper" }],
    };
    const { module, calls } = makeModule();
    await module.load();
    const element = calls.renderer.renderer({ mxEvent: linkEvent }, () => null);
    const component = new element.type(element.props);
    const anchor = findElements(component.render(), "a")[0];
    assert.equal(anchor.props.href, "https://smh.com.au/");
    assert.equal(anchor.props.target, "_blank");
    assert.equal(anchor.props.rel, "noopener noreferrer");
    assert.equal(anchor.props["aria-label"], "Open Sydney Morning Herald");
    assert.equal(anchor.children.length, 1);
    assert.equal(anchor.children[0].type, "svg");
    assert.equal(anchor.children[0].props.width, 22);
});

test("shows warning outcome icon for denied execution and does not fetch at render", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ status: 403, json: async () => ({ code: "action_not_authorized" }) });
    const { module, calls } = makeModule();
    try {
        await module.load();
        const element = calls.renderer.renderer({ mxEvent: event }, () => null);
        const component = new element.type(element.props);
        await findElements(component.render(), "button")[1].props.onClick();
        const output = component.render();
        const outcome = findElements(output, "span").find((node) => node.props.role === "alert");
        assert.equal(outcome.children[0].type, "svg");
        assert.match(outcome.children[1], /denied/);
    } finally {
        globalThis.fetch = originalFetch;
    }
});