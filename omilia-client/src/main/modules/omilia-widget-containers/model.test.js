import assert from "node:assert/strict";
import test from "node:test";

import {
    buildContentUrl,
    collapsedStateKey,
    parseAgoraConfiguration,
    readCollapsedState,
    writeCollapsedState,
} from "./model.js";

const allowedOrigins = ["http://localhost:8092"];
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