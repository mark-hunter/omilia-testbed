import assert from "node:assert/strict";
import test from "node:test";
import {
    deserializeNavigationContext,
    parseEndpointRegistry,
    serializeNavigationContext,
} from "../harmonia-navigation-contract/navigation-contract.js";
import { parseAgoraNavigationConfiguration } from "../omilia-widget-containers/model.js";
import { ARRIVAL_STORAGE_KEY } from "./model.js";

const listeners = new Map();
const stored = new Map();
globalThis.window = {
    React: {
        Component: class {
            constructor(props) { this.props = props; }
        },
        createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    },
    location: {
        origin: "http://localhost:8080",
        hash: "",
        assigned: null,
        assign(url) { this.assigned = url; },
    },
    sessionStorage: {
        getItem: (key) => stored.get(key) || null,
        setItem: (key, value) => stored.set(key, value),
        removeItem: (key) => stored.delete(key),
    },
    addEventListener: (type, listener) => listeners.set(type, listener),
    removeEventListener: (type, listener) => {
        if (listeners.get(type) === listener) listeners.delete(type);
    },
};

const { default: OmiliaContextualNavigationModule } = await import("./index.js");

const pumpId = "urn:uuid:50000000-0000-4000-8000-000000000001";
const triageId = "urn:uuid:40000000-0000-4000-8000-000000000001";
const pumpAlias = "#room-infusion-pump:omilia.local";
const triageAlias = "#room-triage:omilia.local";
const pumpRoomId = "!room-infusion-pump:omilia.local";
const triageRoomId = "!room-triage:omilia.local";
const agoraConfig = {
    managedRooms: [
        {
            roomAlias: pumpAlias,
            entities: [{ id: "pump", type: "device", instance: pumpId }],
            navigationActions: [
                { id: "pump-clinical", label: "Clinical perspective", entityRef: "pump", entityScope: "clinical", app: "iris-entity-panel", page: "entity-overview", uiScope: "activity" },
            ],
        },
        {
            roomAlias: triageAlias,
            entities: [{ id: "triage", type: "room", instance: triageId }],
            navigationActions: [
                { id: "triage-clinical", label: "Triage perspective", entityRef: "triage", entityScope: "clinical", app: "iris-entity-panel", page: "entity-overview", uiScope: "attributes" },
            ],
        },
    ],
};
const endpoints = parseEndpointRegistry({
    version: 1,
    endpoints: [
        { app: "omilia", url: "http://localhost:8080/", transport: { type: "hash-route", route: "harmonia-navigate" }, pages: [{ id: "collaboration-room", scopes: ["timeline", "information"], entityTypes: ["device", "room", "location"] }] },
        { app: "iris-entity-panel", url: "http://localhost:8093/", transport: { type: "query" }, pages: [{ id: "entity-overview", scopes: ["attributes", "activity"], entityTypes: ["device", "room", "location"] }] },
    ],
}, ["http://localhost:8080", "http://localhost:8093"]);

function makeModule() {
    const calls = { renderer: null, roomContent: null, opened: [] };
    const api = {
        config: {
            get: () => ({
                default_server_config: { "m.homeserver": { base_url: "http://localhost:8008" } },
                "net.fhirfactory.harmonia.omilia-contextual-navigation": {},
            }),
        },
        client: { getHomeserverUrl: () => "http://localhost:8008" },
        navigation: {
            registerLocationRenderer: (route, renderer) => (calls.renderer = { route, renderer }),
            openRoom: (roomId) => calls.opened.push(roomId),
        },
        extras: { addRoomContentCallback: (callback) => (calls.roomContent = callback) },
    };
    return { module: new OmiliaContextualNavigationModule(api), calls };
}

function readyModule() {
    const result = makeModule();
    result.module.endpoints = endpoints;
    result.module.navigationByAlias = parseAgoraNavigationConfiguration(agoraConfig);
    result.module.roomIdsByAlias = new Map([[pumpAlias, pumpRoomId], [triageAlias, triageRoomId]]);
    result.module.aliasByRoomId = new Map([[pumpRoomId, pumpAlias], [triageRoomId, triageAlias]]);
    result.module.configurationReady = true;
    return result;
}

function context(targetApp, entity, targetUi = { page: "collaboration-room", scope: "timeline" }) {
    return {
        contract: "harmonia.navigation",
        version: 1,
        target: { app: targetApp, entity, ui: targetUi },
        source: { app: "iris-entity-panel", entity, ui: { page: "entity-overview", scope: "activity" } },
    };
}

test("registers the existing Element route and Room content callbacks", async () => {
    const { module, calls } = makeModule();
    module.refreshConfiguration = async () => {};
    await module.load();

    assert.equal(calls.renderer.route, "harmonia-navigate");
    assert.equal(typeof calls.renderer.renderer, "function");
    assert.equal(typeof calls.roomContent, "function");
    assert.equal(listeners.has("hashchange"), true);
    module.stop();
});

test("resolves deep links by canonical entity to Agora alias and Room ID, replacing context on entity changes", async () => {
    const { module, calls } = readyModule();
    const pumpContext = context("omilia", { type: "device", instance: pumpId, scope: "clinical" });
    window.location.hash = `#/harmonia-navigate?hnc=${serializeNavigationContext(pumpContext)}`;
    module.onHashChange();
    await new Promise((resolve) => setImmediate(resolve));
    module.openPendingRoom();
    assert.deepEqual(calls.opened, [pumpRoomId]);
    assert.equal(JSON.parse(stored.get(ARRIVAL_STORAGE_KEY)).context.target.entity.instance, pumpId);

    const triageContext = context("omilia", { type: "room", instance: triageId, scope: "clinical" });
    window.location.hash = `#/harmonia-navigate?hnc=${serializeNavigationContext(triageContext)}`;
    module.onHashChange();
    await new Promise((resolve) => setImmediate(resolve));
    module.openPendingRoom();
    assert.deepEqual(calls.opened, [pumpRoomId, triageRoomId]);
    assert.equal(JSON.parse(stored.get(ARRIVAL_STORAGE_KEY)).context.target.entity.instance, triageId);
});

test("reports unsupported, unavailable, and malformed navigation without opening a Room", async () => {
    const { module, calls } = readyModule();
    const noRoom = context("omilia", { type: "location", instance: "urn:uuid:60000000-0000-4000-8000-000000000001", scope: "clinical" });
    await assert.rejects(module.resolveNavigation(noRoom, 0), /No Agora-managed Room/);
    const unsupported = context("omilia", { type: "device", instance: pumpId, scope: "clinical" }, { page: "unsupported", scope: "timeline" });
    await assert.rejects(module.resolveNavigation(unsupported, 0), /Unsupported page/);

    window.location.hash = "#/harmonia-navigate?hnc=invalid!";
    module.onHashChange();
    assert.equal(module.getNavigationView().status, "error");
    assert.equal(calls.opened.length, 0);
});

test("builds Omilia-to-Iris action URLs and clears arrival state when another Room is viewed", () => {
    const { module } = readyModule();
    module.openAction(pumpRoomId, module.getRoomNavigation(pumpRoomId).navigationActions[0]);
    const url = new URL(window.location.assigned);
    const navigated = deserializeNavigationContext(url.searchParams.get("hnc"));
    assert.equal(url.origin, "http://localhost:8093");
    assert.equal(navigated.target.entity.instance, pumpId);
    assert.equal(navigated.target.entity.scope, "clinical");
    assert.equal(navigated.source.app, "omilia");
    assert.equal(navigated.source.ui.page, "collaboration-room");

    module.storeArrival({ context: navigated, roomId: pumpRoomId });
    module.viewRoom(triageRoomId);
    assert.equal(stored.has(ARRIVAL_STORAGE_KEY), false);
});