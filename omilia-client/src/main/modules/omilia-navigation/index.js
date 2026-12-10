import { ATTENTION_SPACE_KEY, ENTITY_EVENT_TYPE, getAttentionRoomIds, getStatusPresentation, parseEntityState } from "./model.js";

const React = window.React;

function getEntityFromEvents(events) {
    const state = events.find((event) => event.stateKey === "");
    return state ? parseEntityState(state.content) : null;
}

class EntityHeaderBadge extends React.Component {
    state = { entity: null };

    componentDidMount() {
        this.watchRoom(this.props.roomId);
    }

    componentDidUpdate(previousProps) {
        if (previousProps.roomId !== this.props.roomId) this.watchRoom(this.props.roomId);
    }

    componentWillUnmount() {
        this.unwatchRoom();
    }

    watchRoom(roomId) {
        this.unwatchRoom();
        const room = this.props.api.client.getRoom(roomId);
        if (!room) {
            this.setState({ entity: null });
            return;
        }

        this.stateEvents = room.getStateEvents(this.props.eventType);
        this.onStateEvents = (events) => this.setState({ entity: getEntityFromEvents(events) });
        this.stateEvents.watch(this.onStateEvents);
        this.onStateEvents(this.stateEvents.value);
    }

    unwatchRoom() {
        if (this.stateEvents && this.onStateEvents) this.stateEvents.unwatch(this.onStateEvents);
        this.stateEvents = null;
        this.onStateEvents = null;
    }

    render() {
        if (!this.state.entity) return null;
        const presentation = getStatusPresentation(this.state.entity.status);
        return React.createElement(
            "span",
            {
                "aria-label": `${this.state.entity.entityType}: ${presentation.label}`,
                role: "status",
                style: {
                    border: `1px solid ${presentation.color}`,
                    borderRadius: "999px",
                    color: presentation.color,
                    fontSize: "0.8em",
                    marginInlineStart: "8px",
                    padding: "2px 8px",
                },
            },
            `${this.state.entity.entityType} · ${presentation.label}`,
        );
    }
}

export default class OmiliaNavigationModule {
    static moduleApiVersion = "^2.5.0";

    constructor(api) {
        this.api = api;
        const moduleConfig = api.config.get()["net.fhirfactory.harmonia.omilia-navigation"] || {};
        this.eventType = moduleConfig.entityEventType === ENTITY_EVENT_TYPE ? moduleConfig.entityEventType : ENTITY_EVENT_TYPE;
        this.spaceKey = moduleConfig.attentionSpaceKey || ATTENTION_SPACE_KEY;
        this.stateEventWatchables = new Map();
        this.attentionRoomIds = new Set();
        this.panelItemPublished = false;
    }

    async load() {
        this.api.extras.addRoomHeaderButtonCallback((roomId) =>
            React.createElement(EntityHeaderBadge, {
                api: this.api,
                eventType: this.eventType,
                roomId,
            }),
        );
        this.api.extras.getVisibleRoomBySpaceKey(this.spaceKey, () => Array.from(this.attentionRoomIds));

        // Element awaits every module's load() before rendering its first view, including login.
        // Waiting for the client here would deadlock startup, so room watching runs in the background.
        this.watchRooms().catch((error) => console.error("[omilia-navigation] Failed to watch rooms", error));
    }

    async watchRooms() {
        await this.api.client.waitForClientStarted();
        const roomListStore = this.api.stores.roomListStore;
        await roomListStore.waitForReady();
        this.roomsWatchable = roomListStore.getRooms();
        this.roomsWatchable.watch(this.onRoomsChanged);
        this.onRoomsChanged(this.roomsWatchable.value);
    }

    onRoomsChanged = (rooms) => {
        const currentRoomIds = new Set(rooms.map((room) => room.id));
        for (const [roomId, { watchable, listener }] of this.stateEventWatchables) {
            if (!currentRoomIds.has(roomId)) {
                watchable.unwatch(listener);
                this.stateEventWatchables.delete(roomId);
            }
        }

        for (const room of rooms) {
            if (this.stateEventWatchables.has(room.id)) continue;
            const watchable = room.getStateEvents(this.eventType);
            const listener = () => this.refreshProjection();
            watchable.watch(listener);
            this.stateEventWatchables.set(room.id, { watchable, listener });
        }
        this.refreshProjection();
    };

    refreshProjection() {
        const attentionRoomIds = getAttentionRoomIds(
            Array.from(this.stateEventWatchables, ([id, { watchable }]) => ({
                id,
                entity: getEntityFromEvents(watchable.value),
            })),
        );
        const unchanged =
            attentionRoomIds.size === this.attentionRoomIds.size &&
            Array.from(attentionRoomIds).every((roomId) => this.attentionRoomIds.has(roomId));
        this.attentionRoomIds = attentionRoomIds;
        if (unchanged && this.panelItemPublished) return;

        this.panelItemPublished = true;
        this.api.extras.setSpacePanelItem(this.spaceKey, {
            icon: React.createElement("span", { "aria-hidden": true }, "⚑"),
            label: "Attention",
            onSelected: () => {},
            tooltip: "Rooms with warning or alarm status",
        });
    }
}