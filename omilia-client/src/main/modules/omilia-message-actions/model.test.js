import assert from "node:assert/strict";
import test from "node:test";
import { parseEndpointRegistry } from "../harmonia-navigation-contract/navigation-contract.js";
import {
    buildExecuteRequest,
    mapActionOutcome,
    parseMessageActions,
    resolveNavigationAction,
} from "./model.js";
import { iconIdentifiers, resolveIcon } from "./icons.js";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const sender = "@agora-publisher:omilia.local";
const entity = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" };
const actionId = "123e4567-e89b-42d3-a456-426614174000";
const descriptor = {
    "net.fhirfactory.harmonia.message_actions": {
        version: 1,
        actions: [
            { id: actionId, kind: "navigate", label: "Open Iris context", target: { app: "iris-entity-panel", entity, ui: { page: "entity-overview", scope: "attributes" } } },
            { id: "223e4567-e89b-42d3-a456-426614174000", kind: "execute", label: "Acknowledge", operation: "acknowledge" },
        ],
    },
};
const endpoints = parseEndpointRegistry({
    version: 1,
    endpoints: [
        { app: "omilia", url: "http://localhost:8080/", transport: { type: "hash-route", route: "harmonia-navigate" }, pages: [{ id: "collaboration-room", scopes: ["timeline"], entityTypes: ["device"] }] },
        { app: "iris-entity-panel", url: "http://localhost:8093/", transport: { type: "query" }, pages: [{ id: "entity-overview", scopes: ["attributes"], entityTypes: ["device"] }] },
    ],
}, ["http://localhost:8080", "http://localhost:8093"]);

test("parses trusted, bounded actions and rejects untrusted or malformed descriptors", () => {
    assert.equal(parseMessageActions(descriptor, "@intruder:omilia.local", [sender]).length, 0);
    assert.equal(parseMessageActions(descriptor, sender, [sender]).length, 2);
    assert.equal(parseMessageActions({ ...descriptor, "net.fhirfactory.harmonia.message_actions": { version: 1, actions: [...descriptor["net.fhirfactory.harmonia.message_actions"].actions, descriptor["net.fhirfactory.harmonia.message_actions"].actions[0]] } }, sender, [sender]).length, 0);
    const unsafe = structuredClone(descriptor);
    unsafe["net.fhirfactory.harmonia.message_actions"].actions[0].target.app = "javascript";
    const unsafeNavigation = parseMessageActions(unsafe, sender, [sender])[0];
    assert.throws(() => resolveNavigationAction(unsafeNavigation, endpoints));
});

test("builds an action request without accepting client identity and resolves E6 Iris navigation", () => {
    const actions = parseMessageActions(descriptor, sender, [sender]);
    assert.deepEqual(buildExecuteRequest(actions[1], "!pump:omilia.local", "$event-1"), {
        actionId: actions[1].id,
        roomId: "!pump:omilia.local",
        eventId: "$event-1",
    });
    assert.throws(() => buildExecuteRequest({ ...actions[1], id: "bad" }, "!pump:omilia.local", "$event-1"), /valid message action/);
    const navigation = resolveNavigationAction(actions[0], endpoints);
    const url = new URL(navigation.url);
    assert.equal(url.origin, "http://localhost:8093");
    assert.equal(url.searchParams.has("hnc"), true);
});

test("maps permitted, denied, expired, unavailable, and stale server outcomes", () => {
    assert.equal(mapActionOutcome(200, { status: "completed", message: "Acknowledged." }).status, "success");
    assert.match(mapActionOutcome(403, { code: "action_not_authorized" }).message, /denied/);
    assert.match(mapActionOutcome(410, { code: "action_expired" }).message, /expired/);
    assert.match(mapActionOutcome(404, { code: "action_unavailable" }).message, /no longer available/);
    assert.match(mapActionOutcome(409, { code: "action_already_completed" }).message, /already been completed/);
});

test("keeps the v1 contract unchanged and accepts only allowlisted v2 icons", () => {
    assert.deepEqual(parseMessageActions(descriptor, sender, [sender])[0].kind, "navigate");
    const v1WithIcon = structuredClone(descriptor);
    v1WithIcon["net.fhirfactory.harmonia.message_actions"].actions[0].icon = "pop-out";
    assert.deepEqual(parseMessageActions(v1WithIcon, sender, [sender]), []);

    const v2 = structuredClone(descriptor);
    v2["net.fhirfactory.harmonia.message_actions"].version = 2;
    v2["net.fhirfactory.harmonia.message_actions"].actions[0].icon = "pop-out";
    v2["net.fhirfactory.harmonia.message_actions"].actions[1].icon = "check";
    const parsed = parseMessageActions(v2, sender, [sender]);
    assert.equal(parsed[0].icon, "pop-out");
    assert.equal(parsed[1].icon, "check");

    for (const invalid of ["<svg/onload=alert(1)>", "https://bad.example/icon.svg", 42, null]) {
        const unsafeIcon = structuredClone(v2);
        unsafeIcon["net.fhirfactory.harmonia.message_actions"].actions[0].icon = invalid;
        assert.equal(parseMessageActions(unsafeIcon, sender, [sender])[0].icon, undefined);
    }
});

test("validates v2 external links and uses a local icon fallback", () => {
    const linkDescriptor = {
        "net.fhirfactory.harmonia.message_actions": {
            version: 2,
            actions: [{ id: actionId, kind: "link", label: "Open Sydney Morning Herald", url: "https://smh.com.au", icon: "newspaper" }],
        },
    };
    const parsed = parseMessageActions(linkDescriptor, sender, [sender]);
    assert.deepEqual(parsed[0], { id: actionId, kind: "link", label: "Open Sydney Morning Herald", url: "https://smh.com.au/", icon: "newspaper" });
    linkDescriptor["net.fhirfactory.harmonia.message_actions"].actions[0].icon = "invalid";
    assert.equal(parseMessageActions(linkDescriptor, sender, [sender])[0].icon, "pop-out");

    for (const url of ["javascript:alert(1)", "data:text/html,hi", "http://smh.com.au", "https://user:pass@smh.com.au", "not a URL"]) {
        linkDescriptor["net.fhirfactory.harmonia.message_actions"].actions[0].url = url;
        assert.deepEqual(parseMessageActions(linkDescriptor, sender, [sender]), [], url);
    }
    linkDescriptor["net.fhirfactory.harmonia.message_actions"].actions[0].url = `https://smh.com.au/${"a".repeat(2048)}`;
    assert.deepEqual(parseMessageActions(linkDescriptor, sender, [sender]), []);
});

test("resolves catalogue SVG paths locally without external references", async () => {
    assert.deepEqual([...iconIdentifiers].sort(), ["check", "newspaper", "pop-out", "warning"]);
    assert.equal(resolveIcon("javascript:alert(1)"), null);
    for (const identifier of iconIdentifiers) {
        const source = await readFile(new URL(`./icons/${identifier}.svg`, import.meta.url), "utf8");
        const icon = resolveIcon(identifier);
        for (const { d } of icon.paths) assert.ok(source.includes(d));
        assert.match(source, /stroke="currentColor"/);
        assert.doesNotMatch(source, /(?:href|url\(|<script|<foreignObject)/i);
        assert.ok(fileURLToPath(new URL(`./icons/${identifier}.svg`, import.meta.url)).includes("/omilia-message-actions/icons/"));
    }
});