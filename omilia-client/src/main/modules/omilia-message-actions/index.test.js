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
        assert.equal(findElements(component.render(), "span").some((node) => node.props.role === "status"), true);
    } finally {
        globalThis.fetch = originalFetch;
    }
});