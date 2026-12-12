import {
    buildContentUrl,
    parseAgoraConfiguration,
    parseAgoraNavigationConfiguration,
    readCollapsedState,
    writeCollapsedState,
} from "./model.js";
import {
    parseEndpointRegistry,
    parseNavigationRequest,
    resolveNavigationUrl,
    validateNavigationContext,
} from "../harmonia-navigation-contract/navigation-contract.js";
import {
    bindInitiatingIdentity,
    createPublicationResult,
    parsePublicationRequest,
    parsePublicationResult,
} from "../harmonia-collaboration-contract/collaboration-contract.js";

const React = window.React;
const CONFIG_KEY = "net.fhirfactory.harmonia.omilia-widget-containers";
const PUBLICATION_MESSAGE_TYPE = "harmonia.collaboration.publish";
const PUBLICATION_RESULT_TYPE = "harmonia.collaboration.result";
const SECRET_PARAMETER = /token|auth|secret|password|credential|api[-_]?key|access[-_]?key/i;

function safeLocalStorage() {
    try {
        return window.localStorage;
    } catch {
        return undefined;
    }
}

function errorText(error) {
    return error instanceof Error ? error.message : "Unable to load information";
}

function presentationTheme() {
    if (typeof document === "undefined" || !document.body) return undefined;
    const themeClass = [...document.body.classList].find((className) => className.startsWith("cpd-theme-"));
    if (!themeClass) return undefined;
    return themeClass.toLowerCase().includes("dark") ? "dark" : "light";
}

function safeConfigurationUrl(value) {
    if (typeof value !== "string") return null;
    try {
        const url = new URL(value);
        if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || url.hash) return null;
        for (const key of url.searchParams.keys()) {
            if (SECRET_PARAMETER.test(key)) return null;
        }
        return url.href;
    } catch {
        return null;
    }
}

export class ContainerContent extends React.Component {
    state = { data: null, error: null, refreshKey: 0 };

    componentDidMount() {
        this.startRefresh();
    }

    componentDidUpdate(previousProps) {
        if (
            previousProps.refreshKey !== this.props.refreshKey ||
            previousProps.container.source !== this.props.container.source ||
            previousProps.roomContext.roomId !== this.props.roomContext.roomId
        ) {
            this.stopRefresh();
            this.startRefresh();
        }
    }

    componentWillUnmount() {
        this.stopRefresh();
    }

    startRefresh() {
        this.refresh();
        const { container } = this.props;
        if (container.refreshSeconds <= 0 || container.type === "notice") return;
        this.refreshTimer = setInterval(() => this.refresh(), container.refreshSeconds * 1000);
    }

    stopRefresh() {
        if (this.refreshTimer !== undefined) clearInterval(this.refreshTimer);
        this.refreshTimer = undefined;
        if (this.abortController) this.abortController.abort();
        this.abortController = undefined;
    }

    async refresh() {
        const { container, roomContext } = this.props;
        if (container.type === "iframe") {
            this.setState((state) => ({ refreshKey: state.refreshKey + 1 }));
            return;
        }
        if (container.type !== "status-feed") return;

        if (this.abortController) this.abortController.abort();
        const abortController = new AbortController();
        this.abortController = abortController;
        try {
            const response = await fetch(buildContentUrl(container, roomContext), {
                cache: "no-store",
                credentials: "omit",
                headers: { Accept: "application/json" },
                signal: abortController.signal,
            });
            if (!response.ok) throw new Error(`Information source returned ${response.status}`);
            const data = await response.json();
            if (!abortController.signal.aborted) this.setState({ data, error: null });
        } catch (error) {
            if (!abortController.signal.aborted) this.setState({ data: null, error: errorText(error) });
        }
    }

    render() {
        const { container, roomContext } = this.props;
        if (container.type === "notice") {
            return React.createElement("p", { className: "mx_OmiliaWidgetContainers_notice" }, container.source);
        }
        if (container.type === "iframe") {
            const source = new URL(buildContentUrl(container, roomContext));
            source.searchParams.set("_widget_refresh", String(this.state.refreshKey));
            return React.createElement("iframe", {
                key: this.state.refreshKey,
                title: container.title,
                src: source.href,
                sandbox: "allow-scripts",
                referrerPolicy: "no-referrer",
                loading: "lazy",
                ref: (frame) => this.props.module?.registerNavigationFrame(container, roomContext, frame),
                style: { border: 0, height: `${container.presentation.height}px`, width: "100%" },
            });
        }

        return React.createElement(
            "div",
            { className: "mx_OmiliaWidgetContainers_statusFeed", role: "status" },
            this.state.error
                ? `Information unavailable: ${this.state.error}`
                : this.state.data === null
                  ? "Loading information…"
                  : React.createElement("pre", null, JSON.stringify(this.state.data, null, 2)),
        );
    }
}

export class WidgetContainerCard extends React.Component {
    state = { collapsed: readCollapsedState(safeLocalStorage(), this.props.roomId, this.props.container), refreshKey: 0 };

    componentDidUpdate(previousProps) {
        if (previousProps.presentationVersion !== this.props.presentationVersion) {
            this.setState({
                collapsed: readCollapsedState(safeLocalStorage(), this.props.roomId, this.props.container),
            });
        }
    }

    toggleCollapsed = () => {
        const collapsed = !this.state.collapsed;
        writeCollapsedState(safeLocalStorage(), this.props.roomId, this.props.container.id, collapsed);
        this.setState({ collapsed });
    };

    refresh = () => {
        this.setState((state) => ({ refreshKey: state.refreshKey + 1 }));
    };

    render() {
        const { container, roomId, roomContext } = this.props;
        return React.createElement(
            "article",
            {
                className: "mx_OmiliaWidgetContainers_card",
                "data-container-id": container.id,
                "data-testid": `widget-container-${container.id}`,
                style: { border: "1px solid #c7c7c7", borderRadius: "4px", padding: "8px" },
            },
            React.createElement(
                "header",
                { className: "mx_OmiliaWidgetContainers_header", style: { alignItems: "center", display: "flex", gap: "8px" } },
                React.createElement("h3", { style: { flex: 1, margin: 0 } }, container.title),
                React.createElement(
                    "button",
                    { type: "button", onClick: this.refresh, "aria-label": `Refresh ${container.title}` },
                    "Refresh",
                ),
                React.createElement(
                    "button",
                    {
                        type: "button",
                        onClick: this.toggleCollapsed,
                        "aria-expanded": String(!this.state.collapsed),
                        "aria-label": `${this.state.collapsed ? "Expand" : "Collapse"} ${container.title}`,
                    },
                    this.state.collapsed ? "Expand" : "Collapse",
                ),
            ),
            !this.state.collapsed &&
                React.createElement(
                    "div",
                    {
                        className: "mx_OmiliaWidgetContainers_content",
                        style: { maxHeight: `${container.presentation.height}px`, overflow: "auto" },
                    },
                    React.createElement(ContainerContent, {
                        key: `${roomId}:${container.id}`,
                        container,
                        module: this.props.module,
                        roomContext,
                        refreshKey: this.state.refreshKey,
                    }),
                ),
        );
    }
}

export class RoomContainersHost extends React.Component {
    state = { presentationVersion: 0 };

    componentDidMount() {
        this.unsubscribe = this.props.module.subscribe(() => this.setState((state) => ({
            presentationVersion: state.presentationVersion + 1,
        })));
    }

    componentWillUnmount() {
        if (this.unsubscribe) this.unsubscribe();
    }

    render() {
        const { module, roomId } = this.props;
        const containers = module.getContainersForRoom(roomId);
        if (!containers.length) return null;

        const roomContext = { roomId, roomAlias: module.getRoomAlias(roomId), hostOrigin: window.location.origin, theme: presentationTheme() };
        return React.createElement(
            "section",
            {
                className: "mx_OmiliaWidgetContainers",
                "aria-label": "Room information",
                "data-room-id": roomId,
                "data-testid": "omilia-widget-containers",
                style: {
                    borderBottom: "1px solid #c7c7c7",
                    display: "flex",
                    flexDirection: "column",
                    flexShrink: 0,
                    gap: "8px",
                    maxHeight: "min(600px, 60vh)",
                    overflowY: "auto",
                    padding: "8px 12px",
                },
            },
            React.createElement(
                "button",
                {
                    type: "button",
                    onClick: () => module.setCollapsedForRoom(roomId, containers, !module.areAllCollapsed(roomId, containers)),
                },
                module.areAllCollapsed(roomId, containers) ? "Expand all" : "Collapse all",
            ),
            ...containers.map((container) =>
                React.createElement(WidgetContainerCard, {
                    key: `${roomId}:${container.id}`,
                    container,
                    roomId,
                    module,
                    roomContext,
                    presentationVersion: this.state.presentationVersion,
                }),
            ),
        );
    }
}

export default class OmiliaWidgetContainersModule {
    static moduleApiVersion = "^2.5.0";

    constructor(api) {
        this.api = api;
        this.moduleConfig = api.config.get()[CONFIG_KEY] || {};
        this.agoraConfigUrl = safeConfigurationUrl(this.moduleConfig.agoraConfigUrl);
        this.agoraPublicationUrl = safeConfigurationUrl(this.moduleConfig.agoraPublicationUrl);
        this.presentationEndpointsUrl = safeConfigurationUrl(this.moduleConfig.presentationEndpointsUrl);
        this.allowedContentOrigins = this.moduleConfig.allowedContentOrigins || [];
        this.allowedEndpointOrigins = this.moduleConfig.allowedEndpointOrigins || [];
        this.configuration = new Map();
        this.navigationByAlias = new Map();
        this.navigationByRoomId = new Map();
        this.containersByRoomId = new Map();
        this.aliasByRoomId = new Map();
        this.navigationFrames = new Map();
        this.frameKeys = new Map();
        this.presentationEndpoints = new Map();
        this.listeners = new Set();
        this.refreshing = false;
        this.stopped = false;
        this.pollSeconds = Number.isFinite(this.moduleConfig.pollSeconds)
            ? Math.min(300, Math.max(5, this.moduleConfig.pollSeconds))
            : 30;
    }

    async load() {
        if (typeof this.api.extras.addRoomContentCallback !== "function") {
            console.warn("[omilia-widget-containers] Element Room content extension is unavailable");
            return;
        }

        this.api.extras.addRoomContentCallback((roomId) =>
            React.createElement(RoomContainersHost, { key: roomId, module: this, roomId }),
        );
        window.addEventListener("message", this.onNavigationMessage);
        window.addEventListener("message", this.onPublicationMessage);
        this.pollTimer = setInterval(() => this.refresh(), this.pollSeconds * 1000);
        this.refresh().catch((error) => console.warn("[omilia-widget-containers] Configuration refresh failed", error));
    }

    stop() {
        this.stopped = true;
        window.removeEventListener("message", this.onNavigationMessage);
        window.removeEventListener("message", this.onPublicationMessage);
        if (this.pollTimer !== undefined) clearInterval(this.pollTimer);
        this.pollTimer = undefined;
        this.configuration = new Map();
        this.containersByRoomId = new Map();
        this.aliasByRoomId = new Map();
        this.navigationByAlias = new Map();
        this.navigationByRoomId = new Map();
        this.navigationFrames.clear();
        this.frameKeys.clear();
        this.notifyListeners();
    }

    async refresh() {
        if (this.refreshing || this.stopped) return;
        if (!this.agoraConfigUrl) {
            this.clearConfiguration();
            return;
        }

        this.refreshing = true;
        try {
            const response = await fetch(this.agoraConfigUrl, {
                cache: "no-store",
                credentials: "omit",
                headers: { Accept: "application/json" },
            });
            if (!response.ok) throw new Error(`Agora configuration returned ${response.status}`);
            const agoraConfig = await response.json();
            const parsed = parseAgoraConfiguration(agoraConfig, this.allowedContentOrigins);
            const navigationByAlias = parseAgoraNavigationConfiguration(agoraConfig);
            await this.refreshPresentationEndpoints();
            const resolvedRooms = await Promise.all(
                Array.from(new Set([...parsed.keys(), ...navigationByAlias.keys()])).map(async (roomAlias) => [roomAlias, await this.resolveRoomAlias(roomAlias)]),
            );
            if (this.stopped) return;

            const containersByRoomId = new Map();
            const aliasByRoomId = new Map();
            const navigationByRoomId = new Map();
            for (const [roomAlias, roomId] of resolvedRooms) {
                const containers = parsed.get(roomAlias);
                if (!roomId || aliasByRoomId.has(roomId)) continue;
                aliasByRoomId.set(roomId, roomAlias);
                if (containers?.length) containersByRoomId.set(roomId, containers);
                if (navigationByAlias.has(roomAlias)) navigationByRoomId.set(roomId, navigationByAlias.get(roomAlias));
            }
            this.configuration = parsed;
            this.navigationByAlias = navigationByAlias;
            this.navigationByRoomId = navigationByRoomId;
            this.containersByRoomId = containersByRoomId;
            this.aliasByRoomId = aliasByRoomId;
            this.notifyListeners();
        } catch (error) {
            if (!this.stopped) {
                this.clearConfiguration();
                console.warn("[omilia-widget-containers] Agora configuration unavailable; hiding managed containers", error);
            }
        } finally {
            this.refreshing = false;
        }
    }

    async refreshPresentationEndpoints() {
        this.presentationEndpoints = new Map();
        if (!this.presentationEndpointsUrl) return;
        try {
            const response = await fetch(this.presentationEndpointsUrl, {
                cache: "no-store",
                credentials: "omit",
                headers: { Accept: "application/json" },
            });
            if (!response.ok) throw new Error(`Presentation registry returned ${response.status}`);
            this.presentationEndpoints = parseEndpointRegistry(await response.json(), this.allowedEndpointOrigins);
        } catch (error) {
            console.warn("[omilia-widget-containers] Presentation registry unavailable; embedded navigation is disabled", error);
        }
    }

    registerNavigationFrame(container, roomContext, frame) {
        if (!container.allowNavigationRequests && !container.allowPublicationRequests) return;
        const key = `${roomContext.roomId}:${container.id}`;
        const previous = this.frameKeys.get(key);
        if (previous) this.navigationFrames.delete(previous);
        this.frameKeys.delete(key);
        if (!frame?.contentWindow) return;
        const source = frame.contentWindow;
        this.navigationFrames.set(source, {
            roomId: roomContext.roomId,
            containerId: container.id,
            entity: container.context?.entity || null,
            allowNavigationRequests: container.allowNavigationRequests,
            allowPublicationRequests: container.allowPublicationRequests,
        });
        this.frameKeys.set(key, source);
    }

    onNavigationMessage = (event) => {
        const frame = this.navigationFrames.get(event.source);
        if (!frame?.allowNavigationRequests || event.origin !== "null" || !this.presentationEndpoints.size) return;
        const userActivation = window.navigator?.userActivation;
        if (userActivation && userActivation.isActive !== true) return;
        const roomNavigation = this.navigationByRoomId.get(frame.roomId);
        if (!roomNavigation) return;
        try {
            const requestedContext = parseNavigationRequest(event.data);
            const entity = Array.from(roomNavigation.entities.values()).find((candidate) =>
                candidate.type === requestedContext.target.entity.type && candidate.instance === requestedContext.target.entity.instance,
            );
            if (!entity) throw new TypeError("Embedded navigation entity is not configured for this Room");
            const context = validateNavigationContext({
                ...requestedContext,
                source: {
                    app: "omilia",
                    entity: { ...entity, scope: requestedContext.target.entity.scope },
                    ui: { page: "collaboration-room", scope: "timeline" },
                },
            });
            window.location.assign(resolveNavigationUrl(context, this.presentationEndpoints));
        } catch (error) {
            console.warn("[omilia-widget-containers] Rejected embedded navigation request", error);
        }
    };

    onPublicationMessage = async (event) => {
        const frame = this.navigationFrames.get(event.source);
        if (!frame?.allowPublicationRequests || event.origin !== "null" || event.data?.type !== PUBLICATION_MESSAGE_TYPE) return;
        if (window.navigator?.userActivation?.isActive !== true) {
            this.replyToPublication(event, this.publicationFailure(event.data.request, "A recent user action is required"));
            return;
        }

        let request;
        try {
            if (Object.keys(event.data).some((key) => !["type", "request"].includes(key))) throw new TypeError("Unsupported publication message fields");
            request = parsePublicationRequest(event.data.request);
            if (!frame.entity || request.targetRoomId !== frame.roomId ||
                request.entity.type !== frame.entity.type || request.entity.instance !== frame.entity.instance || request.entity.scope !== frame.entity.scope) {
                throw new TypeError("Publication request does not match this widget's Room and entity context");
            }
            const initiatingUserId = this.api.profile?.value?.userId;
            const boundRequest = bindInitiatingIdentity(request, initiatingUserId);
            if (!this.agoraPublicationUrl) throw new Error("Agora publication is not configured");
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), 10000);
            let response;
            try {
                response = await fetch(this.agoraPublicationUrl, {
                    method: "POST",
                    cache: "no-store",
                    credentials: "omit",
                    headers: { Accept: "application/json", "Content-Type": "application/json" },
                    body: JSON.stringify(boundRequest),
                    signal: controller.signal,
                });
            } finally {
                clearTimeout(timeout);
            }
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) {
                const status = response.status === 403 ? "denied" : response.status === 409 ? "conflict" : "failed";
                this.replyToPublication(event, createPublicationResult({
                    publicationId: request.publicationId,
                    status,
                    message: typeof payload.message === "string" && payload.message.trim() ? payload.message.slice(0, 240) : `Agora publication returned ${response.status}`,
                }));
                return;
            }
            const result = parsePublicationResult(payload);
            if (result.publicationId !== request.publicationId) throw new TypeError("Agora returned a result for a different publication");
            this.replyToPublication(event, result);
        } catch (error) {
            console.warn("[omilia-widget-containers] Rejected collaboration publication request", error);
            const result = this.publicationFailure(request || event.data.request, errorText(error));
            if (result) this.replyToPublication(event, result);
        }
    };

    publicationFailure(input, message) {
        try {
            const request = parsePublicationRequest(input);
            return createPublicationResult({
                publicationId: request.publicationId,
                status: "failed",
                message: message.slice(0, 240) || "Publication could not be completed",
            });
        } catch {
            return null;
        }
    }

    replyToPublication(event, result) {
        if (!result || typeof event.source?.postMessage !== "function") return;
        event.source.postMessage({ type: PUBLICATION_RESULT_TYPE, result }, "*");
    }

    async resolveRoomAlias(roomAlias) {
        const homeserverUrl =
            this.api.client.getHomeserverUrl?.() ??
            this.api.config.get().default_server_config?.["m.homeserver"]?.base_url;
        if (typeof homeserverUrl !== "string") return null;

        try {
            const homeserver = new URL(homeserverUrl);
            if (!["http:", "https:"].includes(homeserver.protocol) || homeserver.username || homeserver.password) return null;
            const directoryUrl = new URL(
                `/_matrix/client/v3/directory/room/${encodeURIComponent(roomAlias)}`,
                homeserver.origin,
            );
            const response = await fetch(directoryUrl.href, {
                cache: "no-store",
                credentials: "omit",
                headers: { Accept: "application/json" },
            });
            if (!response.ok) return null;
            const directoryEntry = await response.json();
            return typeof directoryEntry.room_id === "string" && directoryEntry.room_id.startsWith("!")
                ? directoryEntry.room_id
                : null;
        } catch {
            return null;
        }
    }

    clearConfiguration() {
        this.configuration = new Map();
        this.navigationByAlias = new Map();
        this.navigationByRoomId = new Map();
        this.containersByRoomId = new Map();
        this.aliasByRoomId = new Map();
        this.navigationFrames.clear();
        this.frameKeys.clear();
        this.notifyListeners();
    }

    getContainersForRoom(roomId) {
        return this.containersByRoomId.get(roomId) || [];
    }

    getRoomAlias(roomId) {
        return this.aliasByRoomId.get(roomId) || null;
    }

    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    notifyListeners() {
        for (const listener of this.listeners) listener();
    }

    areAllCollapsed(roomId, containers) {
        return containers.every((container) => readCollapsedState(safeLocalStorage(), roomId, container));
    }

    setCollapsedForRoom(roomId, containers, collapsed) {
        for (const container of containers) {
            writeCollapsedState(safeLocalStorage(), roomId, container.id, collapsed);
        }
        this.notifyListeners();
    }
}