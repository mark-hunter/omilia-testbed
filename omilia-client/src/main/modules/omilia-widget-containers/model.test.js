import assert from "node:assert/strict";
import test from "node:test";

import {
    buildContentUrl,
    collapsedStateKey,
    parseAgoraConfiguration,
    parseAgoraNavigationConfiguration,
    readCollapsedState,
    writeCollapsedState,
} from "./model.js";

const allowedOrigins = ["http://localhost:8092", "http://localhost:8093"];
const roomAlias = "#pump-1:omilia.local";

function container(id, overrides = {}) {
    return {
        id,
        type: "status-feed",
        title: id,
        source: "http://localhost:8092/status",
        order: 0,
        enabled: true,
        presentation: { collapsed: false, height: 220 },
        ...overrides,
    };
}

test("parses multiple enabled containers in configured order and omits disabled containers", () => {
    const parsed = parseAgoraConfiguration(
        {
            managedRooms: [
                {
                    roomAlias,
                    containers: [
                        container("later", { order: 20 }),
                        container("disabled", { enabled: false }),
                        container("first", { order: 1 }),
                    ],
                },
            ],
        },
        allowedOrigins,
    );

    assert.deepEqual(
        parsed.get(roomAlias).map(({ id }) => id),
        ["first", "later"],
    );
});

test("rejects unsafe content references and invalid room/container data", () => {
    const parsed = parseAgoraConfiguration(
        {
            managedRooms: [
                {
                    roomAlias,
                    containers: [
                        container("foreign", { source: "http://example.org/status" }),
                        container("credential", { source: "http://localhost:8092/status?access_token=secret" }),
                        container("bad-id", { id: "bad id" }),
                        container("safe"),
                    ],
                },
                { roomAlias: "not-an-alias", containers: [container("ignored")] },
            ],
        },
        allowedOrigins,
    );

    assert.deepEqual(parsed.get(roomAlias).map(({ id }) => id), ["safe"]);
    assert.equal(parsed.has("not-an-alias"), false);
    assert.deepEqual(parseAgoraConfiguration({ managedRooms: "invalid" }, allowedOrigins).size, 0);
});

test("content references receive explicit room context without credentials", () => {
    const [feed] = parseAgoraConfiguration(
        { managedRooms: [{ roomAlias, containers: [container("feed")] }] },
        allowedOrigins,
    ).get(roomAlias);
    const source = new URL(buildContentUrl(feed, { roomId: "!room:omilia.local", roomAlias }));

    assert.equal(source.searchParams.get("room_id"), "!room:omilia.local");
    assert.equal(source.searchParams.get("room_alias"), roomAlias);
    assert.equal(source.searchParams.has("access_token"), false);
});

test("entity context is validated and isolated in each Room iframe URL", () => {
    const pumpContext = {
        entity: {
            type: "device",
            instance: "urn:uuid:50000000-0000-4000-8000-000000000001",
            scope: "operational",
        },
    };
    const triageContext = {
        entity: {
            type: "room",
            instance: "urn:uuid:40000000-0000-4000-8000-000000000001",
            scope: "clinical",
        },
    };
    const configuration = parseAgoraConfiguration(
        {
            managedRooms: [
                { roomAlias, containers: [container("pump-panel", { type: "iframe", source: "http://localhost:8093/", context: pumpContext })] },
                { roomAlias: "#room-triage:omilia.local", containers: [container("triage-panel", { type: "iframe", source: "http://localhost:8093/", context: triageContext })] },
            ],
        },
        allowedOrigins,
    );
    const pump = new URL(buildContentUrl(configuration.get(roomAlias)[0], {
        roomId: "!pump:omilia.local",
        roomAlias,
        theme: "dark",
    }));
    const triage = new URL(buildContentUrl(configuration.get("#room-triage:omilia.local")[0], {
        roomId: "!triage:omilia.local",
        roomAlias: "#room-triage:omilia.local",
        theme: "light",
    }));

    assert.equal(pump.searchParams.get("context_version"), "1");
    assert.equal(pump.searchParams.get("entity_instance"), pumpContext.entity.instance);
    assert.equal(pump.searchParams.get("entity_scope"), "operational");
    assert.equal(pump.searchParams.get("room_id"), "!pump:omilia.local");
    assert.equal(pump.searchParams.get("theme"), "dark");
    assert.equal(triage.searchParams.get("entity_instance"), triageContext.entity.instance);
    assert.equal(triage.searchParams.get("entity_type"), "room");
    assert.equal(triage.searchParams.get("room_id"), "!triage:omilia.local");
    assert.equal(triage.searchParams.get("theme"), "light");
    assert.notEqual(pump.searchParams.get("entity_instance"), triage.searchParams.get("entity_instance"));
});

test("publication capability is an explicit boolean and remains disabled by default", () => {
    const config = parseAgoraConfiguration({
        managedRooms: [{
            roomAlias,
            containers: [
                container("enabled", {
                    type: "iframe",
                    source: "http://localhost:8093/",
                    context: { entity: { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" } },
                    allowPublicationRequests: true,
                }),
                container("invalid", { allowPublicationRequests: "yes" }),
                container("default"),
            ],
        }],
    }, allowedOrigins);

    assert.equal(config.get(roomAlias).find(({ id }) => id === "enabled").allowPublicationRequests, true);
    assert.equal(config.get(roomAlias).find(({ id }) => id === "default").allowPublicationRequests, false);
    assert.equal(config.get(roomAlias).some(({ id }) => id === "invalid"), false);
});

test("validates and forwards named iframe presentation views", () => {
    const config = parseAgoraConfiguration({
        managedRooms: [{ roomAlias, containers: [container("panel", {
            type: "iframe",
            source: "http://localhost:8093/",
            presentation: { height: 440, view: "OperationalComponentRoomView" },
        })] }],
    }, allowedOrigins);
    const [panel] = config.get(roomAlias);
    const url = new URL(buildContentUrl(panel, { roomId: "!room:omilia.local", roomAlias }));

    assert.equal(url.searchParams.get("presentation_view"), "OperationalComponentRoomView");
    assert.equal(panel.presentation.height, 440);
});

test("does not trust a presentation identifier already present in the iframe source URL", () => {
    const config = parseAgoraConfiguration({
        managedRooms: [{ roomAlias, containers: [container("panel", {
            type: "iframe",
            source: "http://localhost:8093/?presentation_view=ClinicalActivityRoomView",
        })] }],
    }, allowedOrigins);
    const [panel] = config.get(roomAlias);
    const url = new URL(buildContentUrl(panel, { roomId: "!room:omilia.local", roomAlias }));

    assert.equal(url.searchParams.has("presentation_view"), false);
});

test("rejects malformed or non-iframe named presentation views", () => {
    const parsed = parseAgoraConfiguration({
        managedRooms: [{ roomAlias, containers: [
            container("bad-name", { type: "iframe", source: "http://localhost:8093/", presentation: { view: "../RemoteComponent" } }),
            container("not-iframe", { presentation: { view: "OperationalComponentRoomView" } }),
            container("safe", { type: "iframe", source: "http://localhost:8093/" }),
        ] }],
    }, allowedOrigins);

    assert.deepEqual(parsed.get(roomAlias).map(({ id }) => id), ["safe"]);
});

test("Room navigation actions preserve the canonical entity while selecting distinct functional perspectives", () => {
    const pump = "urn:uuid:50000000-0000-4000-8000-000000000001";
    const navigation = parseAgoraNavigationConfiguration({
        managedRooms: [{
            roomAlias,
            entities: [{ id: "pump", type: "device", instance: pump }],
            navigationActions: [
                { id: "operational", label: "Operational", entityRef: "pump", entityScope: "operational", app: "iris-entity-panel", page: "entity-overview", uiScope: "attributes" },
                { id: "clinical", label: "Clinical", entityRef: "pump", entityScope: "clinical", app: "iris-entity-panel", page: "entity-overview", uiScope: "activity" },
                { id: "invalid-ref", label: "Invalid", entityRef: "missing", entityScope: "clinical", app: "iris-entity-panel", page: "entity-overview", uiScope: "activity" },
            ],
        }],
    });

    const actions = navigation.get(roomAlias).navigationActions;
    assert.equal(actions.length, 2);
    assert.equal(actions[0].target.entity.instance, pump);
    assert.equal(actions[0].target.entity.scope, "operational");
    assert.equal(actions[1].target.entity.instance, pump);
    assert.equal(actions[1].target.entity.scope, "clinical");
    assert.equal(actions[1].target.ui.scope, "activity");
});

test("navigation request permission and host origin are explicit and validated", () => {
    const config = parseAgoraConfiguration({
        managedRooms: [{ roomAlias, containers: [container("panel", {
            type: "iframe",
            source: "http://localhost:8093/",
            allowNavigationRequests: true,
        })] }],
    }, allowedOrigins);
    const [panel] = config.get(roomAlias);
    const iframeUrl = new URL(buildContentUrl(panel, {
        roomId: "!room:omilia.local",
        roomAlias,
        hostOrigin: "http://localhost:8080",
    }));

    assert.equal(iframeUrl.searchParams.get("host_origin"), "http://localhost:8080");
    const unsafe = new URL(buildContentUrl(panel, {
        roomId: "!room:omilia.local",
        hostOrigin: "https://user:pass@example.org",
    }));
    assert.equal(unsafe.searchParams.has("host_origin"), false);
});

test("invalid entity context fails closed while context-free E4 containers remain compatible", () => {
    const parsed = parseAgoraConfiguration(
        {
            managedRooms: [
                {
                    roomAlias,
                    containers: [
                        container("bad-context", {
                            type: "iframe",
                            source: "http://localhost:8093/",
                            context: { entity: { type: "device", instance: "not-an-entity-id", scope: "operational" } },
                        }),
                        container("legacy-iframe", { type: "iframe", source: "http://localhost:8092/info" }),
                    ],
                },
            ],
        },
        allowedOrigins,
    );

    assert.deepEqual(parsed.get(roomAlias).map(({ id }) => id), ["legacy-iframe"]);
    assert.equal(parsed.get(roomAlias)[0].context, undefined);
});

test("collapsed presentation state is isolated by room and overrides the configured default", () => {
    const values = new Map();
    const storage = {
        getItem: (key) => values.get(key) ?? null,
        setItem: (key, value) => values.set(key, value),
    };
    const panel = container("summary", { presentation: { collapsed: true } });

    assert.equal(readCollapsedState(storage, "!room-a:omilia.local", panel), true);
    writeCollapsedState(storage, "!room-a:omilia.local", panel.id, false);
    writeCollapsedState(storage, "!room-b:omilia.local", panel.id, true);
    assert.equal(readCollapsedState(storage, "!room-a:omilia.local", panel), false);
    assert.equal(readCollapsedState(storage, "!room-b:omilia.local", panel), true);
    assert.notEqual(
        collapsedStateKey("!room-a:omilia.local", panel.id),
        collapsedStateKey("!room-b:omilia.local", panel.id),
    );
});