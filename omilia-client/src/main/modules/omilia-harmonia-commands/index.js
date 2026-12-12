import { getCommandCompletions, mapCommandResponse } from "./model.js";

const React = window.React;
const CONFIG_KEY = "net.fhirfactory.harmonia.omilia-harmonia-commands";
const CACHE_DURATION_MS = 60_000;

function safeEndpoint(value) {
    if (typeof value !== "string") throw new Error("Agora command service is not configured");
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) {
        throw new Error("Agora command service URL is not safe");
    }
    return url.href;
}

async function readJson(response) {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

function CommandResultPanel({ module, roomId }) {
    const subscribe = React.useCallback((listener) => module.subscribe(listener), [module]);
    const getSnapshot = React.useCallback(() => module.getResult(roomId), [module, roomId]);
    const result = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
    if (!result) return null;

    const isError = result.status === "error";
    const children = [
        React.createElement("strong", { key: "title" }, isError ? "Harmonia command — " + result.category : "Harmonia command result"),
        React.createElement("p", { key: "privacy", style: { margin: "4px 0" } }, "Only visible to you; not posted to this Room."),
    ];
    if (result.status === "pending") {
        children.push(React.createElement("p", { key: "pending", role: "status" }, "Running command…"));
    } else if (isError) {
        children.push(React.createElement("p", { key: "message", role: "alert" }, result.message));
    } else {
        if (result.roomAlias) children.push(React.createElement("p", { key: "room", style: { margin: "4px 0" } }, `Room context: ${result.roomAlias}`));
        children.push(React.createElement("table", { key: "nodes", style: { borderCollapse: "collapse" } },
            React.createElement("thead", null, React.createElement("tr", null,
                React.createElement("th", { scope: "col", style: { textAlign: "start", paddingInlineEnd: "16px" } }, "Node"),
                React.createElement("th", { scope: "col", style: { textAlign: "start" } }, "Status"))),
            React.createElement("tbody", null, ...result.nodes.map((node) => React.createElement("tr", { key: node.id },
                React.createElement("td", { style: { paddingInlineEnd: "16px" } }, node.id),
                React.createElement("td", null, node.status))))));
    }
    children.push(React.createElement("button", {
        key: "dismiss",
        type: "button",
        onClick: () => module.dismiss(roomId),
        style: { marginTop: "8px" },
    }, "Dismiss"));

    return React.createElement("section", {
        className: "mx_OmiliaHarmoniaCommand_result",
        "aria-label": "Harmonia command result",
        style: {
            margin: "8px 0",
            padding: "10px 12px",
            border: "1px solid var(--cpd-color-border-interactive, currentColor)",
            borderRadius: "6px",
            maxWidth: "520px",
        },
    }, ...children);
}

export default class OmiliaHarmoniaCommandsModule {
    static moduleApiVersion = "^2.5.0";

    constructor(api) {
        this.api = api;
        this.config = api.config.get()[CONFIG_KEY] || {};
        this.vocabularies = new Map();
        this.results = new Map();
        this.listeners = new Set();
    }

    async load() {
        this.api.extras.addRoomContentCallback((roomId) => React.createElement(CommandResultPanel, {
            key: `harmonia-command-result-${roomId}`,
            module: this,
            roomId,
        }));
        this.api.extras.registerSlashCommand({
            command: "harmonia",
            args: "<resource and parameters>",
            description: "Run an authorised simulated Harmonia command",
            getCompletions: (args, context) => this.getCompletions(args, context),
            run: (args, context) => this.executeCommand(args, context),
        });
    }

    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    };

    getResult(roomId) {
        return this.results.get(roomId) || null;
    }

    publishResult(roomId, result) {
        this.results.set(roomId, result);
        for (const listener of this.listeners) listener();
    }

    dismiss(roomId) {
        this.results.delete(roomId);
        for (const listener of this.listeners) listener();
    }

    async getCompletions(args, { roomId }) {
        try {
            const vocabulary = await this.getVocabulary(roomId);
            return getCommandCompletions(args, vocabulary);
        } catch {
            return [];
        }
    }

    async getVocabulary(roomId) {
        const now = Date.now();
        const cached = this.vocabularies.get(roomId);
        if (cached?.vocabulary && cached.expiresAt > now) return cached.vocabulary;
        if (cached?.promise) return cached.promise;

        const promise = (async () => {
            const token = await this.requestToken();
            const response = await fetch(safeEndpoint(this.config.agoraVocabularyUrl), {
                method: "POST",
                cache: "no-store",
                credentials: "omit",
                headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ roomId }),
            });
            const payload = await readJson(response);
            if (!response.ok || !payload || !Array.isArray(payload.resources)) throw new Error("Agora command vocabulary is unavailable");
            this.vocabularies.set(roomId, { vocabulary: payload, expiresAt: Date.now() + CACHE_DURATION_MS });
            return payload;
        })();
        this.vocabularies.set(roomId, { promise, expiresAt: now + CACHE_DURATION_MS });
        try {
            return await promise;
        } catch (error) {
            this.vocabularies.delete(roomId);
            throw error;
        }
    }

    async requestToken() {
        if (typeof this.api.client?.requestOpenIdToken !== "function") throw new Error("This Element build cannot request a Matrix OpenID token");
        const token = await this.api.client.requestOpenIdToken();
        if (typeof token !== "string" || !token) throw new Error("Element did not provide a Matrix OpenID token");
        return token;
    }

    async executeCommand(args, { roomId }) {
        this.publishResult(roomId, { status: "pending" });
        let token;
        try {
            token = await this.requestToken();
        } catch (error) {
            this.publishResult(roomId, {
                status: "error",
                category: "identity",
                message: error instanceof Error ? error.message : "Element could not provide an authenticated Matrix identity.",
            });
            return;
        }

        try {
            const response = await fetch(safeEndpoint(this.config.agoraExecuteUrl), {
                method: "POST",
                cache: "no-store",
                credentials: "omit",
                headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify({ roomId, command: `/harmonia ${args.trim()}` }),
            });
            const outcome = mapCommandResponse(response.status, await readJson(response));
            this.publishResult(roomId, outcome);
        } catch (error) {
            this.publishResult(roomId, {
                status: "error",
                category: "execution",
                message: error instanceof Error ? error.message : "Agora could not complete this command.",
            });
        }
    }
}