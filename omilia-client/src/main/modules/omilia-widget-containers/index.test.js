import assert from "node:assert/strict";
import test from "node:test";
import {
    createNavigationRequest,
    deserializeNavigationContext,
    parseEndpointRegistry,
} from "../harmonia-navigation-contract/navigation-contract.js";
import { createPublicationRequest, createPublicationResult } from "../harmonia-collaboration-contract/collaboration-contract.js";

const eventListeners = new Map();
globalThis.window = {
    React: {
        Component: class {
            constructor(props) {
                this.props = props;
            }

            setState(update) {
                this.state = { ...this.state, ...(typeof update === "function" ? update(this.state) : update) };
            }
        },
        createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    },
    localStorage: {
        getItem: () => null,
        setItem: () => {},
    },
    location: { origin: "http://localhost:8080", assigned: null, assign(url) { this.assigned = url; } },
    navigator: { userActivation: { isActive: true } },
    addEventListener: (type, listener) => eventListeners.set(type, listener),
    removeEventListener: (type, listener) => {
        if (eventListeners.get(type) === listener) eventListeners.delete(type);
    },
};

const { ContainerContent, RoomContainersHost, default: OmiliaWidgetContainersModule } = await import("./index.js");

const configKey = "net.fhirfactory.harmonia.omilia-widget-containers";
const configUrl = "http://localhost:8091/widget-containers.json";
const roomA = "!room-a:omilia.local";
const roomB = "!room-b:omilia.local";
const aliasA = "#room-a:omilia.local";
const aliasB = "#room-b:omilia.local";

function makeApi(overrides = {}) {
    const calls = { callback: null };
    const api = {
        config: {
            get: () => ({
                default_server_config: { "m.homeserver": { base_url: "http://localhost:8008" } },
                [configKey]: {
                    agoraConfigUrl: configUrl,
                    agoraPublicationUrl: "http://localhost:8095/api/v1/publications",
                    presentationEndpointsUrl: "http://localhost:8091/presentation-endpoints.json",
                    allowedContentOrigins: ["http://localhost:8092"],
                    allowedEndpointOrigins: ["http://localhost:8080", "http://localhost:8093"],
                    pollSeconds: 30,
                },
            }),
        },
        client: { getHomeserverUrl: () => "http://localhost:8008" },
        profile: { value: { userId: "@iris-e5-verifier:omilia.local" } },
        extras: { addRoomContentCallback: (callback) => (calls.callback = callback) },
        ...overrides,
    };
    return { api, calls };
}

function response(data, ok = true) {
    return { ok, status: ok ? 200 : 503, json: async () => data };
}

function roomConfig(roomAlias, id, title, sourcePath) {
    return {
        roomAlias,
        containers: [
            {
                id,
                type: "status-feed",
                title,
                source: `http://localhost:8092${sourcePath}`,
                order: 1,
                enabled: true,
                presentation: { collapsed: false, height: 220 },
                refreshSeconds: 30,
            },
        ],
    };
}

test("load registers a keyed room host without waiting for the configuration service", async () => {
    const originalFetch = globalThis.fetch;
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    globalThis.fetch = () => new Promise(() => {});
    globalThis.setInterval = () => 1;
    globalThis.clearInterval = () => {};
    const { api, calls } = makeApi();
    const module = new OmiliaWidgetContainersModule(api);

    try {
        await Promise.race([
            module.load(),
            new Promise((_, reject) => setTimeout(() => reject(new Error("load() blocked startup")), 100)),
        ]);
        const host = calls.callback(roomA);
        assert.equal(host.type, RoomContainersHost);
        assert.equal(host.props.key, roomA);
        module.stop();
    } finally {
        globalThis.fetch = originalFetch;
        globalThis.setInterval = originalSetInterval;
        globalThis.clearInterval = originalClearInterval;
    }
});

test("configuration resolves managed room aliases and switches containers without leaking room content", async () => {
    const originalFetch = globalThis.fetch;
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    globalThis.setInterval = () => 1;
    globalThis.clearInterval = () => {};
    globalThis.fetch = async (url) => {
        const requestUrl = new URL(url);
        if (requestUrl.href === configUrl) {
            const roomAConfig = roomConfig(aliasA, "a-feed", "Room A feed", "/room-a");
            roomAConfig.containers.push({
                id: "a-note",
                type: "notice",
                title: "Room A note",
                source: "Only for Room A",
                order: 2,
                enabled: true,
                presentation: { collapsed: false, height: 120 },
                refreshSeconds: 0,
            });
            return response({
                managedRooms: [
                    roomAConfig,
                    roomConfig(aliasB, "b-feed", "Room B feed", "/room-b"),
                ],
            });
        }
        if (requestUrl.pathname.endsWith(encodeURIComponent(aliasA))) return response({ room_id: roomA });
        if (requestUrl.pathname.endsWith(encodeURIComponent(aliasB))) return response({ room_id: roomB });
        return response({}, false);
    };

    const { api, calls } = makeApi();
    const module = new OmiliaWidgetContainersModule(api);
    try {
        await module.load();
        await new Promise((resolve) => setImmediate(resolve));
        assert.equal(module.getContainersForRoom(roomA)[0].title, "Room A feed");
        assert.equal(module.getContainersForRoom(roomB)[0].title, "Room B feed");
        assert.equal(module.getContainersForRoom("!unmanaged:omilia.local").length, 0);
        assert.equal(module.getRoomAlias(roomA), aliasA);

        const hostAElement = calls.callback ? calls.callback(roomA) : new RoomContainersHost({ module, roomId: roomA });
        const hostBElement = calls.callback ? calls.callback(roomB) : new RoomContainersHost({ module, roomId: roomB });
        const hostA = new hostAElement.type(hostAElement.props);
        const hostB = new hostBElement.type(hostBElement.props);
        assert.equal(hostA.render().props.style.maxHeight, "min(600px, 60vh)");
        assert.deepEqual(
            hostA.render().children.slice(1).map((child) => child.props.container.id),
            ["a-feed", "a-note"],
        );
        assert.equal(hostB.render().children[1].props.container.title, "Room B feed");
        assert.equal(new RoomContainersHost({ module, roomId: "!unmanaged:omilia.local" }).render(), null);
    } finally {
        module.stop();
        globalThis.fetch = originalFetch;
        globalThis.setInterval = originalSetInterval;
        globalThis.clearInterval = originalClearInterval;
    }
});

test("Agora service failure fails closed and clears a previous room configuration", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (url) => {
        if (new URL(url).href === configUrl) return response({ managedRooms: [roomConfig(aliasA, "a-feed", "Room A feed", "/room-a")] });
        return response({ room_id: roomA });
    };
    const { api } = makeApi();
    const module = new OmiliaWidgetContainersModule(api);
    try {
        await module.refresh();
        assert.equal(module.getContainersForRoom(roomA).length, 1);
        globalThis.fetch = async () => response({}, false);
        await module.refresh();
        assert.equal(module.getContainersForRoom(roomA).length, 0);
    } finally {
        module.stop();
        globalThis.fetch = originalFetch;
    }
});

test("container content iframe is sandboxed and its refresh timer is cleared on unmount", () => {
    const originalSetInterval = globalThis.setInterval;
    const originalClearInterval = globalThis.clearInterval;
    let timerCallback;
    let clearedTimer;
    globalThis.setInterval = (callback) => {
        timerCallback = callback;
        return 42;
    };
    globalThis.clearInterval = (timer) => (clearedTimer = timer);

    const container = {
        id: "embed",
        type: "iframe",
        title: "Independent source",
        source: "http://localhost:8092/info",
        refreshSeconds: 10,
        presentation: { collapsed: false, height: 220 },
    };
    const content = new ContainerContent({
        container,
        roomContext: { roomId: roomA, roomAlias: aliasA },
        refreshKey: 0,
    });
    try {
        content.componentDidMount();
        const frame = content.render();
        assert.equal(frame.props.sandbox, "allow-scripts");
        assert.equal(frame.props.referrerPolicy, "no-referrer");
        assert.equal(new URL(frame.props.src).searchParams.get("room_id"), roomA);
        assert.equal(typeof timerCallback, "function");
        content.componentWillUnmount();
        assert.equal(clearedTimer, 42);
    } finally {
        globalThis.setInterval = originalSetInterval;
        globalThis.clearInterval = originalClearInterval;
    }
});

test("embedded navigation accepts only a registered opaque-origin iframe and resolves through the host registry", async () => {
    const { api } = makeApi();
    const module = new OmiliaWidgetContainersModule(api);
    const entity = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "clinical" };
    const sourceWindow = {};
    const assigned = [];
    const previousAssign = window.location.assign;
    window.location.assign = (url) => assigned.push(url);
    module.presentationEndpoints = parseEndpointRegistry({
        version: 1,
        endpoints: [
            { app: "omilia", url: "http://localhost:8080/", transport: { type: "hash-route", route: "harmonia-navigate" }, pages: [{ id: "collaboration-room", scopes: ["timeline", "information"], entityTypes: ["device"] }] },
            { app: "iris-entity-panel", url: "http://localhost:8093/", transport: { type: "query" }, pages: [{ id: "entity-overview", scopes: ["attributes", "activity"], entityTypes: ["device"] }] },
        ],
    }, ["http://localhost:8080", "http://localhost:8093"]);
    module.navigationByRoomId.set(roomA, {
        entities: new Map([["pump", { type: "device", instance: entity.instance }]]),
    });
    module.registerNavigationFrame({ id: "panel", allowNavigationRequests: true }, { roomId: roomA }, { contentWindow: sourceWindow });
    const request = createNavigationRequest({
        contract: "harmonia.navigation",
        version: 1,
        target: { app: "iris-entity-panel", entity, ui: { page: "entity-overview", scope: "activity" } },
        source: { app: "iris-entity-panel", entity, ui: { page: "entity-overview", scope: "activity" } },
    });

    try {
        module.onNavigationMessage({ source: sourceWindow, origin: "null", data: request });
        assert.equal(assigned.length, 1);
        const url = new URL(assigned[0]);
        const context = deserializeNavigationContext(url.searchParams.get("hnc"));
        assert.equal(context.target.entity.instance, entity.instance);
        assert.equal(context.source.app, "omilia");
        assert.equal(context.source.ui.page, "collaboration-room");

        module.onNavigationMessage({ source: {}, origin: "null", data: request });
        module.onNavigationMessage({ source: sourceWindow, origin: "http://localhost:8093", data: request });
        window.navigator.userActivation.isActive = false;
        module.onNavigationMessage({ source: sourceWindow, origin: "null", data: request });
        assert.equal(assigned.length, 1);
    } finally {
        module.stop();
        window.location.assign = previousAssign;
        window.navigator.userActivation.isActive = true;
    }
});

test("publication relay binds the opaque iframe to its Room, entity, and authenticated module profile", async () => {
    const originalFetch = globalThis.fetch;
    let forwarded;
    let reply;
    globalThis.fetch = async (url, options) => {
        forwarded = { url, options };
        return response(createPublicationResult({ publicationId: "223e4567-e89b-42d3-a456-426614174000", status: "published", message: "Published to the associated Room.", eventId: "$event" }));
    };
    const { api } = makeApi();
    api.profile.value.userId = "@iris-e5-verifier:omilia.local";
    const module = new OmiliaWidgetContainersModule(api);
    const entity = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" };
    const sourceWindow = { postMessage: (message, targetOrigin) => { reply = { message, targetOrigin }; } };
    module.registerNavigationFrame({
        id: "pump-panel",
        allowNavigationRequests: true,
        allowPublicationRequests: true,
        context: { entity },
    }, { roomId: roomA }, { contentWindow: sourceWindow });
    const request = createPublicationRequest({
        publicationId: "223e4567-e89b-42d3-a456-426614174000",
        operationId: "123e4567-e89b-42d3-a456-426614174000",
        operationVersion: 2,
        entity,
        targetRoomId: roomA,
        intent: "notify",
        initiatingUserId: "@untrusted-widget:omilia.local",
    });

    try {
        await module.onPublicationMessage({ source: sourceWindow, origin: "null", data: { type: "harmonia.collaboration.publish", request } });
        assert.equal(forwarded.url, "http://localhost:8095/api/v1/publications");
        assert.equal(forwarded.options.credentials, "omit");
        assert.equal(forwarded.options.method, "POST");
        const forwardedRequest = JSON.parse(forwarded.options.body);
        assert.equal(forwardedRequest.initiatingUserId, "@iris-e5-verifier:omilia.local");
        assert.equal(forwardedRequest.targetRoomId, roomA);
        assert.equal(reply.message.result.status, "published");
        assert.equal(reply.targetOrigin, "*");
    } finally {
        module.stop();
        globalThis.fetch = originalFetch;
    }
});

test("publication relay rejects wrong Rooms, entities, origins, and missing user activation", async () => {
    const originalFetch = globalThis.fetch;
    let fetchCount = 0;
    let replies = 0;
    globalThis.fetch = async () => {
        fetchCount += 1;
        return response({});
    };
    const module = new OmiliaWidgetContainersModule(makeApi().api);
    const entity = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" };
    const sourceWindow = { postMessage: () => { replies += 1; } };
    module.registerNavigationFrame({
        id: "pump-panel",
        allowPublicationRequests: true,
        context: { entity },
    }, { roomId: roomA }, { contentWindow: sourceWindow });
    const request = createPublicationRequest({
        publicationId: "223e4567-e89b-42d3-a456-426614174000",
        operationId: "123e4567-e89b-42d3-a456-426614174000",
        operationVersion: 2,
        entity,
        targetRoomId: roomB,
        intent: "notify",
    });
    const originalActivation = window.navigator.userActivation.isActive;

    try {
        await module.onPublicationMessage({ source: sourceWindow, origin: "http://localhost:8093", data: { type: "harmonia.collaboration.publish", request } });
        await module.onPublicationMessage({ source: sourceWindow, origin: "null", data: { type: "harmonia.collaboration.publish", request } });
        assert.equal(fetchCount, 0);
        assert.equal(replies, 1);
        window.navigator.userActivation.isActive = false;
        await module.onPublicationMessage({ source: sourceWindow, origin: "null", data: { type: "harmonia.collaboration.publish", request: { ...request, targetRoomId: roomA } } });
        assert.equal(fetchCount, 0);
        assert.equal(replies, 2);
    } finally {
        module.stop();
        window.navigator.userActivation.isActive = originalActivation;
        globalThis.fetch = originalFetch;
    }
});