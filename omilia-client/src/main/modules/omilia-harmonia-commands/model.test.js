import assert from "node:assert/strict";
import test from "node:test";
import { getCommandCompletions, mapCommandResponse, tokenizeCommandArguments } from "./model.js";

const vocabulary = {
    resources: ["entity"],
    commands: {
        entity: {
            description: "Engineering entities",
            parameters: [
                { name: "--type", description: "Entity type", values: ["Node"] },
                { name: "--action", description: "Operation", values: ["List"] },
            ],
        },
    },
};

test("offers resources, unused parameter names, and values progressively", () => {
    assert.equal(getCommandCompletions("ent", vocabulary)[0].insertText, "entity ");
    assert.deepEqual(getCommandCompletions("entity --", vocabulary).map(({ label }) => label), ["--type", "--action"]);
    assert.deepEqual(getCommandCompletions("entity --type=", vocabulary).map(({ label }) => label), ["Node"]);
    assert.equal(getCommandCompletions("entity --type=Node ", vocabulary)[0].label, "--action");
});

test("supports parameter ordering and does not suggest an already-entered parameter", () => {
    assert.equal(getCommandCompletions("entity --action=List --type=", vocabulary)[0].insertText, "entity --action=List --type=Node ");
    assert.deepEqual(getCommandCompletions("entity --type=Node --", vocabulary).map(({ label }) => label), ["--action"]);
});

test("does not offer commands removed from the provider vocabulary", () => {
    assert.deepEqual(getCommandCompletions("", { resources: [], commands: {} }), []);
    assert.deepEqual(getCommandCompletions("entity --", { resources: ["entity"], commands: {} }), []);
});

test("tokenizes command input without inventing a general parser", () => {
    assert.deepEqual(tokenizeCommandArguments("  entity   --type=Node --action=List "), ["entity", "--type=Node", "--action=List"]);
    assert.deepEqual(tokenizeCommandArguments(null), []);
});

test("keeps success results and failure categories distinct", () => {
    assert.deepEqual(mapCommandResponse(200, { status: "success", roomAlias: "#eng:example", nodes: [{ id: "node-001", status: "OPERATIONAL" }] }), {
        status: "success", roomAlias: "#eng:example", nodes: [{ id: "node-001", status: "OPERATIONAL" }],
    });
    assert.deepEqual(mapCommandResponse(403, { category: "authorisation", message: "Denied" }), {
        status: "error", category: "authorisation", message: "Denied",
    });
});