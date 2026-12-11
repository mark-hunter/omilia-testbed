import assert from "node:assert/strict";
import test from "node:test";

import {
    buildReturnContext,
    createNavigationRequest,
    deserializeNavigationContext,
    parseEndpointRegistry,
    parseNavigationRequest,
    resolveNavigationUrl,
    serializeNavigationContext,
    validateNavigationContext,
} from "./navigation-contract.js";

const entity = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" };
const context = {
    contract: "harmonia.navigation",
    version: 1,
    target: { app: "iris-entity-panel", entity, ui: { page: "entity-overview", scope: "activity" } },
    source: {
        app: "omilia",
        entity,
        ui: { page: "collaboration-room", scope: "timeline" },
        returnTo: { app: "iris-workflow", entity, ui: { page: "workflow-activity", scope: "tasks" } },
    },
    intent: "inspect",
    correlationId: "e6-example-001",
    extensions: { "org.harmonia.navigation:activity": { id: "rounds-1", label: "Ward rounds" } },
};

const registry = {
    version: 1,
    endpoints: [
        {
            app: "omilia",
            url: "http://localhost:8080/",
            transport: { type: "hash-route", route: "harmonia-navigate" },
            pages: [{ id: "collaboration-room", scopes: ["timeline", "information"], entityTypes: ["device", "room"] }],
        },
        {
            app: "iris-entity-panel",
            url: "http://localhost:8093/",
            transport: { type: "query" },
            hostsEmbedded: true,
            pages: [{ id: "entity-overview", scopes: ["attributes", "activity"], entityTypes: ["device", "room"] }],
        },
        {
            app: "iris-workflow",
            url: "http://localhost:8094/",
            transport: { type: "query" },
            pages: [{ id: "workflow-activity", scopes: ["tasks", "timeline"], entityTypes: ["device", "room"] }],
        },
    ],
};

test("validates and round-trips the versioned context, canonical entity, and namespaced extension", () => {
    const validated = validateNavigationContext(context);
    const decoded = deserializeNavigationContext(serializeNavigationContext(validated));

    assert.deepEqual(decoded, validated);
    assert.equal(decoded.target.entity.instance, entity.instance);
    assert.equal(decoded.source.ui.page, "collaboration-room");
    assert.deepEqual(decoded.extensions["org.harmonia.navigation:activity"], { id: "rounds-1", label: "Ward rounds" });
});

test("rejects Matrix identifiers, unsupported contract versions, missing fields, and non-namespaced extensions", () => {
    assert.throws(() => validateNavigationContext({ ...context, target: { ...context.target, entity: { ...entity, instance: "!room:omilia.local" } } }), /instance is invalid/);
    assert.throws(() => validateNavigationContext({ ...context, version: 2 }), /version is unsupported/);
    assert.throws(() => validateNavigationContext({ ...context, target: { ...context.target, ui: { page: "entity-overview" } } }), /ui.scope is required/);
    assert.throws(() => validateNavigationContext({ ...context, extensions: { activity: "rounds" } }), /not namespaced/);
    assert.throws(() => validateNavigationContext({ ...context, extensions: { "org.harmonia.navigation:access-token": "never" } }), /credential/);
});

test("rejects oversized extension values and oversized or malformed URL payloads", () => {
    assert.throws(
        () => validateNavigationContext({ ...context, extensions: { "org.harmonia.navigation:data": "x".repeat(1025) } }),
        /size limit/,
    );
    assert.throws(() => deserializeNavigationContext("a".repeat(2049)), /size limit/);
    assert.throws(() => deserializeNavigationContext("not-base64!"), /could not be decoded/);
});

test("parses a versioned registry and resolves independently hosted query and hash-route destinations", () => {
    const endpoints = parseEndpointRegistry(registry, ["http://localhost:8080", "http://localhost:8093", "http://localhost:8094"]);
    const irisUrl = new URL(resolveNavigationUrl(context, endpoints));
    const omiliaContext = { ...context, target: { ...context.target, app: "omilia", ui: { page: "collaboration-room", scope: "information" } } };
    const omiliaUrl = new URL(resolveNavigationUrl(omiliaContext, endpoints));

    assert.equal(irisUrl.origin, "http://localhost:8093");
    assert.equal(deserializeNavigationContext(irisUrl.searchParams.get("hnc")).target.entity.instance, entity.instance);
    assert.equal(omiliaUrl.hash.startsWith("#/harmonia-navigate?hnc="), true);
    assert.equal(deserializeNavigationContext(new URLSearchParams(omiliaUrl.hash.split("?")[1]).get("hnc")).target.app, "omilia");
});

test("rejects unknown apps, unsupported pages/scopes/entity types, unavailable endpoints, and unsafe URLs", () => {
    const endpoints = parseEndpointRegistry(registry, ["http://localhost:8080", "http://localhost:8093", "http://localhost:8094"]);
    assert.throws(() => resolveNavigationUrl({ ...context, target: { ...context.target, app: "unknown" } }, endpoints), /Unknown navigation target/);
    assert.throws(() => resolveNavigationUrl({ ...context, target: { ...context.target, ui: { page: "not-supported", scope: "activity" } } }, endpoints), /Unsupported page/);
    assert.throws(() => resolveNavigationUrl({ ...context, target: { ...context.target, ui: { page: "entity-overview", scope: "private" } } }, endpoints), /Unsupported scope/);
    assert.throws(() => resolveNavigationUrl({ ...context, target: { ...context.target, entity: { ...entity, type: "patient" } } }, endpoints), /Unsupported entity type/);

    const unavailable = parseEndpointRegistry({ ...registry, endpoints: registry.endpoints.map((endpoint) => endpoint.app === "iris-entity-panel" ? { ...endpoint, available: false } : endpoint) });
    assert.throws(() => resolveNavigationUrl(context, unavailable), /unavailable/);
    assert.throws(() => parseEndpointRegistry({ ...registry, endpoints: [{ ...registry.endpoints[1], url: "javascript:alert(1)" }] }), /safe HTTP/);
    assert.throws(() => parseEndpointRegistry(registry, ["https://trusted.example"]), /outside the allowed origins/);
});

test("builds a bounded return context without replacing the canonical entity or source perspective", () => {
    const returned = buildReturnContext(context);

    assert.equal(returned.intent, "return");
    assert.equal(returned.target.app, "omilia");
    assert.equal(returned.target.entity.instance, entity.instance);
    assert.deepEqual(returned.target.ui, { page: "collaboration-room", scope: "timeline" });
    assert.equal(returned.source.app, "iris-entity-panel");
    assert.deepEqual(returned.source.returnTo, context.source.returnTo);
});

test("creates and parses embedded navigation requests while rejecting malformed envelopes", () => {
    const request = createNavigationRequest(context);
    assert.deepEqual(parseNavigationRequest(request), validateNavigationContext(context));
    assert.throws(() => parseNavigationRequest({ ...request, version: 2 }), /unsupported/);
    assert.throws(() => parseNavigationRequest({ ...request, extra: true }), /not supported/);
});