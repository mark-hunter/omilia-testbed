import { buildReturnContext, validateNavigationContext } from "../harmonia-navigation-contract/navigation-contract.js";
import { parseAgoraNavigationConfiguration } from "../omilia-widget-containers/model.js";
import {
    ARRIVAL_STORAGE_KEY,
    NAVIGATION_ROUTE,
    SOURCE_APP,
    checkTarget,
    createRoomNavigationContext,
    findRoomAliasForEntity,
    parseOmiliaNavigationLocation,
    parsePresentationEndpoints,
    resolveNavigationUrl,
} from "./model.js";

const React = window.React;
const CONFIG_KEY = "net.fhirfactory.harmonia.omilia-contextual-navigation";
const ROOM_ID = /^!(?:[^:\s]{1,255}:\S{1,255}|[A-Za-z0-9_-]{43})$/;

function safeSessionStorage() {
    try {
        return window.sessionStorage;
    } catch {
        return undefined;
    }
}

function safeJson(response, label) {
    if (!response.ok) throw new Error(`${label} returned ${response.status}`);
    return response.json();
}

class NavigationLanding extends React.Component {
    state = this.props.module.getNavigationView();

    componentDidMount() {
        this.unsubscribe = this.props.module.subscribe(() => {
            this.setState(this.props.module.getNavigationView());
            this.props.module.openPendingRoom();
        });
        this.props.module.retryPendingNavigation();
        this.props.module.openPendingRoom();
    }

    componentWillUnmount() {
        if (this.unsubscribe) this.unsubscribe();
    }

    render() {
        const { context, error, status } = this.state;
        const returnUrl = context ? this.props.module.getReturnUrl(context) : null;
        return React.createElement(
            "main",
            { className: "mx_OmiliaContextualNavigation_landing", role: "region", "aria-label": "Contextual navigation" },
            React.createElement("h1", null, "Contextual navigation"),
            status === "resolving" && React.createElement("p", { role: "status" }, "Resolving the requested entity and collaboration Room…"),
            error && React.createElement("p", { role: "alert" }, error),
            returnUrl && React.createElement("a", { href: returnUrl }, "Return to the originating presentation"),
        );
    }
}

class RoomNavigationPanel extends React.Component {
    state = { version: 0 };

    componentDidMount() {
        this.props.module.viewRoom(this.props.roomId);
        this.unsubscribe = this.props.module.subscribe(() => this.setState((state) => ({ version: state.version + 1 })));
    }

    componentDidUpdate(previousProps) {
        if (previousProps.roomId !== this.props.roomId) this.props.module.viewRoom(this.props.roomId);
    }

    componentWillUnmount() {
        if (this.unsubscribe) this.unsubscribe();
    }

    render() {
        const { module, roomId } = this.props;
        const navigation = module.getRoomNavigation(roomId);
        const arrival = module.getArrivalForRoom(roomId);
        if (!navigation && !arrival) return null;
        const returnUrl = arrival ? module.getReturnUrl(arrival.context) : null;
        return React.createElement(
            "section",
            { className: "mx_OmiliaContextualNavigation_room", "aria-label": "Entity perspectives" },
            navigation?.navigationActions.length > 0 && React.createElement(
                "nav",
                { "aria-label": "Open entity perspective" },
                ...navigation.navigationActions.map((action) => React.createElement(
                    "button",
                    { key: action.id, type: "button", onClick: () => module.openAction(roomId, action) },
                    action.label,
                )),
            ),
            arrival && React.createElement(
                "div",
                { role: "status", className: "mx_OmiliaContextualNavigation_arrival" },
                "Opened from another presentation with entity context preserved. ",
                returnUrl && React.createElement("a", { href: returnUrl }, "Return to source"),
            ),
        );
    }
}

export default class OmiliaContextualNavigationModule {
    static moduleApiVersion = "^2.5.0";

    constructor(api) {
        this.api = api;
        this.config = api.config.get()[CONFIG_KEY] || {};
        this.endpoints = new Map();
        this.navigationByAlias = new Map();
        this.roomIdsByAlias = new Map();
        this.aliasByRoomId = new Map();
        this.listeners = new Set();
        this.navigationView = { context: null, error: "", status: "idle" };
        this.navigationVersion = 0;
        this.configurationReady = false;
    }

    async load() {
        if (typeof this.api.navigation?.registerLocationRenderer === "function") {
            this.api.navigation.registerLocationRenderer(NAVIGATION_ROUTE, () => React.createElement(NavigationLanding, { module: this }));
        }
        if (typeof this.api.extras?.addRoomContentCallback === "function") {
            this.api.extras.addRoomContentCallback((roomId) => React.createElement(RoomNavigationPanel, {
                key: roomId,
                module: this,
                roomId,
            }));
        }
        window.addEventListener("hashchange", this.onHashChange);
        this.onHashChange();
        this.refreshConfiguration().catch((error) => {
            this.navigationView = { ...this.navigationView, status: "error", error: `Navigation configuration is unavailable: ${error.message}` };
            this.notifyListeners();
        });
    }

    stop() {
        window.removeEventListener("hashchange", this.onHashChange);
        this.listeners.clear();
    }

    onHashChange = () => {
        const parsed = parseOmiliaNavigationLocation(window.location);
        if (parsed.status === "not-navigation") {
            this.navigationVersion++;
            this.pendingContext = null;
            this.navigationView = { context: null, error: "", status: "idle" };
            this.notifyListeners();
            return;
        }
        if (parsed.status === "invalid") {
            this.navigationView = { context: null, error: `Invalid navigation context: ${parsed.reason}`, status: "error" };
            this.notifyListeners();
            return;
        }
        const version = ++this.navigationVersion;
        this.navigationView = { context: parsed.context, error: "", status: "resolving" };
        this.notifyListeners();
        this.resolveNavigation(parsed.context, version).catch((error) => {
            if (version !== this.navigationVersion) return;
            this.navigationView = { context: parsed.context, error: error.message, status: "error" };
            this.notifyListeners();
        });
    };

    async refreshConfiguration() {
        const configUrl = this.config.agoraConfigUrl;
        const endpointsUrl = this.config.presentationEndpointsUrl;
        if (typeof configUrl !== "string" || typeof endpointsUrl !== "string") throw new Error("Agora configuration URLs are missing");
        const [agoraResponse, endpointsResponse] = await Promise.all([
            fetch(configUrl, { cache: "no-store", credentials: "omit", headers: { Accept: "application/json" } }),
            fetch(endpointsUrl, { cache: "no-store", credentials: "omit", headers: { Accept: "application/json" } }),
        ]);
        const [agoraConfig, endpointConfig] = await Promise.all([
            safeJson(agoraResponse, "Agora Room configuration"),
            safeJson(endpointsResponse, "Presentation endpoint registry"),
        ]);
        this.navigationByAlias = parseAgoraNavigationConfiguration(agoraConfig);
        this.endpoints = parsePresentationEndpoints(endpointConfig, this.config.allowedEndpointOrigins || []);
        const rooms = await Promise.all(Array.from(this.navigationByAlias.keys(), async (alias) => [alias, await this.resolveRoomAlias(alias)]));
        this.roomIdsByAlias = new Map(rooms.filter(([, roomId]) => roomId));
        this.aliasByRoomId = new Map(rooms.filter(([, roomId]) => roomId).map(([alias, roomId]) => [roomId, alias]));
        this.configurationReady = true;
        this.retryPendingNavigation();
        this.notifyListeners();
    }

    async resolveRoomAlias(roomAlias) {
        const homeserverUrl = this.api.client.getHomeserverUrl?.() ??
            this.api.config.get().default_server_config?.["m.homeserver"]?.base_url;
        if (typeof homeserverUrl !== "string") return null;
        try {
            const homeserver = new URL(homeserverUrl);
            if (!["http:", "https:"].includes(homeserver.protocol) || homeserver.username || homeserver.password) return null;
            const url = new URL(`/_matrix/client/v3/directory/room/${encodeURIComponent(roomAlias)}`, homeserver.origin);
            const response = await fetch(url.href, { cache: "no-store", credentials: "omit", headers: { Accept: "application/json" } });
            if (!response.ok) return null;
            const result = await response.json();
            return typeof result.room_id === "string" && ROOM_ID.test(result.room_id) ? result.room_id : null;
        } catch {
            return null;
        }
    }

    async resolveNavigation(context, version) {
        if (!this.configurationReady) {
            this.pendingContext = context;
            return;
        }
        const endpoint = this.endpoints.get(SOURCE_APP);
        checkTarget(context, endpoint);
        if (context.target.app !== SOURCE_APP) throw new TypeError(`This route only accepts targets for ${SOURCE_APP}`);
        const roomAlias = findRoomAliasForEntity(this.navigationByAlias, context.target.entity);
        if (!roomAlias) throw new Error("No Agora-managed Room is configured for this entity.");
        const roomId = this.roomIdsByAlias.get(roomAlias);
        if (!roomId) throw new Error(`The Agora-managed Room ${roomAlias} is unavailable or cannot be resolved.`);
        if (version !== this.navigationVersion) return;
        this.storeArrival({ context, roomId });
        this.pendingRoomToOpen = roomId;
        this.navigationView = { context, error: "", status: "ready" };
        this.notifyListeners();
    }

    openPendingRoom() {
        if (!this.pendingRoomToOpen) return;
        const roomId = this.pendingRoomToOpen;
        this.pendingRoomToOpen = null;
        this.api.navigation.openRoom(roomId);
    }

    retryPendingNavigation() {
        if (this.pendingContext && this.endpoints.size && this.navigationByAlias.size) {
            const context = this.pendingContext;
            this.pendingContext = null;
            const version = this.navigationVersion;
            this.resolveNavigation(context, version).catch((error) => {
                if (version !== this.navigationVersion) return;
                this.navigationView = { context, error: error.message, status: "error" };
                this.notifyListeners();
            });
        }
    }

    openAction(roomId, action) {
        const roomAlias = this.aliasByRoomId.get(roomId);
        const navigation = roomAlias ? this.navigationByAlias.get(roomAlias) : null;
        if (!navigation) return;
        const source = {
            app: SOURCE_APP,
            entity: action.target.entity,
            ui: { page: "collaboration-room", scope: "timeline" },
        };
        const arrival = this.readArrival();
        const previousSource = arrival?.context.source;
        const returnTo = previousSource && previousSource.app !== SOURCE_APP
            ? {
                app: previousSource.app,
                ...(previousSource.entity ? { entity: previousSource.entity } : {}),
                ui: previousSource.ui,
            }
            : undefined;
        const context = createRoomNavigationContext(action, source, {
            intent: "inspect",
            ...(returnTo ? { returnTo } : {}),
        });
        const url = resolveNavigationUrl(context, this.endpoints);
        window.location.assign(url);
    }

    viewRoom(roomId) {
        const arrival = this.readArrival();
        if (arrival && arrival.roomId !== roomId) {
            safeSessionStorage()?.removeItem(ARRIVAL_STORAGE_KEY);
            this.notifyListeners();
        }
    }

    getRoomNavigation(roomId) {
        const alias = this.aliasByRoomId.get(roomId);
        return alias ? this.navigationByAlias.get(alias) || null : null;
    }

    getArrivalForRoom(roomId) {
        const arrival = this.readArrival();
        return arrival?.roomId === roomId ? arrival : null;
    }

    readArrival() {
        try {
            const raw = safeSessionStorage()?.getItem(ARRIVAL_STORAGE_KEY);
            if (!raw) return null;
            const arrival = JSON.parse(raw);
            if (!arrival || typeof arrival !== "object" || !ROOM_ID.test(arrival.roomId)) return null;
            return { context: validateNavigationContext(arrival.context), roomId: arrival.roomId };
        } catch {
            return null;
        }
    }

    storeArrival(arrival) {
        try {
            safeSessionStorage()?.setItem(ARRIVAL_STORAGE_KEY, JSON.stringify(arrival));
        } catch {
            // Return navigation remains available through the current URL if session storage is disabled.
        }
    }

    getReturnUrl(context) {
        try {
            const returnContext = buildReturnContext(context);
            return resolveNavigationUrl(returnContext, this.endpoints);
        } catch {
            return null;
        }
    }

    getNavigationView() {
        return this.navigationView;
    }

    subscribe(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    notifyListeners() {
        for (const listener of this.listeners) listener();
    }
}