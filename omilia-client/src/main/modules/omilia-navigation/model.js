export const ENTITY_EVENT_TYPE = "net.fhirfactory.harmonia.entity";
export const ATTENTION_SPACE_KEY = "omilia-attention";

const entityTypes = new Set(["hospital", "department", "ward", "room", "device", "integration"]);
const entityStatuses = new Set(["normal", "warning", "alarm"]);
const attentionEntityTypes = new Set(["room", "device", "integration"]);
const canonicalEntityId = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const statusPresentation = {
    normal: { label: "Normal", color: "#26734d" },
    warning: { label: "Warning", color: "#9a6700" },
    alarm: { label: "Alarm", color: "#b42318" },
};

export function parseEntityState(content) {
    if (!content || typeof content !== "object" || Array.isArray(content)) return null;
    if (!entityTypes.has(content.entityType)) return null;
    if (typeof content.entityId !== "string" || !canonicalEntityId.test(content.entityId)) return null;
    if (!entityStatuses.has(content.status)) return null;

    return {
        entityType: content.entityType,
        entityId: content.entityId,
        status: content.status,
    };
}

export function getStatusPresentation(status) {
    return Object.hasOwn(statusPresentation, status) ? statusPresentation[status] : undefined;
}

export function getAttentionRoomIds(rooms) {
    const roomIds = new Set();
    for (const room of rooms) {
        const entity = parseEntityState(room.entity);
        if (
            entity &&
            attentionEntityTypes.has(entity.entityType) &&
            (entity.status === "warning" || entity.status === "alarm")
        ) {
            roomIds.add(room.id);
        }
    }
    return roomIds;
}