import assert from "node:assert/strict";
import test from "node:test";

import { serializeNavigationContext } from "../harmonia-navigation-contract/navigation-contract.js";
import {
    createRoomNavigationContext,
    findRoomAliasForEntity,
    parseNavigationContextFromSearch,
    parseOmiliaNavigationLocation,
} from "./model.js";

const entity = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" };
const context = {
    contract: "harmonia.navigation",
    version: 1,
    target: { app: "omilia", entity, ui: { page: "collaboration-room", scope: "timeline" } },
    source: { app: "iris-entity-panel", entity, ui: { page: "entity-overview", scope: "activity" } },
};

test("parses an Omilia hash route and standalone query context without changing canonical identity", () => {
    const encoded = serializeNavigationContext(context);
    const hashResult = parseOmiliaNavigationLocation({ hash: `#/harmonia-navigate?hnc=${encoded}` });
    const queryResult = parseNavigationContextFromSearch(`?hnc=${encoded}`);

    assert.equal(hashResult.status, "valid");
    assert.equal(queryResult.status, "valid");
    assert.equal(hashResult.context.target.entity.instance, entity.instance);
    assert.equal(parseOmiliaNavigationLocation({ hash: "#/room/!room:omilia.local" }).status, "not-navigation");
    assert.equal(parseOmiliaNavigationLocation({ hash: `#/harmonia-navigate?hnc=${encoded}&hnc=${encoded}` }).status, "invalid");
    assert.equal(parseNavigationContextFromSearch("").status, "missing");
});

test("reports malformed hash and query contexts instead of retaining a previous entity", () => {
    assert.equal(parseOmiliaNavigationLocation({ hash: "#/harmonia-navigate?hnc=not-base64!" }).status, "invalid");
    assert.equal(parseNavigationContextFromSearch("?hnc=not-base64!").status, "invalid");
});

test("resolves entities to Agora aliases and creates a source-preserving Room action context", () => {
    const alias = "#room-infusion-pump:omilia.local";
    const navigationByAlias = new Map([[alias, { entities: new Map([["pump", { type: "device", instance: entity.instance }]]) }]]);
    const action = {
        target: { app: "iris-entity-panel", entity: { ...entity, scope: "clinical" }, ui: { page: "entity-overview", scope: "activity" } },
    };
    const source = { app: "omilia", entity, ui: { page: "collaboration-room", scope: "timeline" } };
    const contextFromRoom = createRoomNavigationContext(action, source);

    assert.equal(findRoomAliasForEntity(navigationByAlias, entity), alias);
    assert.equal(findRoomAliasForEntity(navigationByAlias, { ...entity, instance: "urn:uuid:70000000-0000-4000-8000-000000000001" }), null);
    assert.equal(contextFromRoom.target.entity.scope, "clinical");
    assert.equal(contextFromRoom.source.entity.instance, entity.instance);
    assert.deepEqual(contextFromRoom.source.ui, source.ui);
});