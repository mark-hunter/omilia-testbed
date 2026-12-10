import assert from "node:assert/strict";
import test from "node:test";

class TestWatchable {
    constructor(value) {
        this.value = value;
        this.listeners = new Set();
    }

    watch(listener) {
        this.listeners.add(listener);
    }

    unwatch(listener) {
        this.listeners.delete(listener);
    }

    set(value) {
        this.value = value;
        for (const listener of this.listeners) listener(value);
    }
}

globalThis.window = {
    React: {
        Component: class {},
        createElement: (type, props, ...children) => ({ type, props, children }),
    },
};

const { default: OmiliaNavigationModule } = await import("./index.js");

const entityState = (status) => [
    {
        stateKey: "",
        content: {
            entityType: "device",
            entityId: "urn:uuid:50000000-0000-4000-8000-000000000001",
            status,
        },
    },
];

function createApi(clientStarted) {
    const calls = { panelItems: 0, visibleRooms: null };
    const roomState = new TestWatchable(entityState("normal"));
    const rooms = new TestWatchable([{ id: "!pump:omilia.local", getStateEvents: () => roomState }]);
    const api = {
        config: { get: () => ({}) },
        client: { waitForClientStarted: () => clientStarted },
        stores: { roomListStore: { waitForReady: async () => {}, getRooms: () => rooms } },
        extras: {
            addRoomHeaderButtonCallback: () => {},
            getVisibleRoomBySpaceKey: (_spaceKey, callback) => {
                calls.visibleRooms = callback;
            },
            setSpacePanelItem: () => {
                calls.panelItems += 1;
            },
        },
    };
    return { api, calls, roomState };
}

test("load resolves before the Matrix client starts, so Element can render login", async () => {
    const { api, calls } = createApi(new Promise(() => {}));
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error("load() blocked startup")), 1000));

    await Promise.race([new OmiliaNavigationModule(api).load(), timeout]);
    assert.equal(typeof calls.visibleRooms, "function");
    assert.deepEqual(calls.visibleRooms(), []);
});

test("projection follows entity state after the client starts and republishes only on change", async () => {
    let startClient;
    const { api, calls, roomState } = createApi(new Promise((resolve) => (startClient = resolve)));
    const module = new OmiliaNavigationModule(api);
    await module.load();

    startClient();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.deepEqual(calls.visibleRooms(), []);
    assert.equal(calls.panelItems, 1);

    roomState.set(entityState("alarm"));
    assert.deepEqual(calls.visibleRooms(), ["!pump:omilia.local"]);
    assert.equal(calls.panelItems, 2);

    roomState.set(entityState("warning"));
    assert.equal(calls.panelItems, 2);
});
