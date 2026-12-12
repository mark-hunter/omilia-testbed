const PRESENTATION_ID = /^[A-Z][A-Za-z0-9]{0,63}$/;

export const PRESENTATIONS = Object.freeze({
  OperationalComponentRoomView: Object.freeze({
    id: "OperationalComponentRoomView",
    title: "Operational component view",
    kind: "room",
    entityTypes: Object.freeze(["device"]),
    scopes: Object.freeze(["operational"]),
    defaultTab: "status",
    tabs: Object.freeze([
      Object.freeze({ id: "status", label: "Status", content: "status" }),
      Object.freeze({ id: "activities", label: "Activities", content: "activities" }),
      Object.freeze({ id: "device-log", label: "Device log", content: "device-log" }),
      Object.freeze({ id: "workflow", label: "Maintenance", content: "workflow" }),
      Object.freeze({ id: "edit", label: "Edit", content: "edit" }),
    ]),
  }),
  ClinicalActivityRoomView: Object.freeze({
    id: "ClinicalActivityRoomView",
    title: "Clinical activity view",
    kind: "room",
    entityTypes: Object.freeze(["room"]),
    scopes: Object.freeze(["clinical"]),
    defaultTab: "activities",
    tabs: Object.freeze([
      Object.freeze({ id: "activities", label: "Care activities", content: "activities" }),
      Object.freeze({ id: "workflow", label: "Workflow", content: "workflow" }),
      Object.freeze({ id: "overview", label: "Overview", content: "overview" }),
      Object.freeze({ id: "edit", label: "Edit", content: "edit" }),
    ]),
  }),
  IrisDefaultView: Object.freeze({
    id: "IrisDefaultView",
    title: "Iris information workspace",
    kind: "default",
    entityTypes: Object.freeze(["device", "room", "location"]),
    scopes: Object.freeze(["operational", "clinical", "organisational"]),
    defaultTab: "workspace",
    tabs: Object.freeze([]),
  }),
});

function invalid(reason) {
  return { status: "invalid", presentation: null, reason };
}

export function parsePresentationRequest(search) {
  const params = new URLSearchParams(typeof search === "string" ? search.replace(/^\?/, "") : "");
  const requested = params.getAll("presentation_view");
  if (requested.length === 0) return { status: "missing", id: null, reason: "" };
  if (requested.length !== 1) return { status: "invalid", id: null, reason: "Presentation view must be supplied exactly once." };
  if (!PRESENTATION_ID.test(requested[0])) return { status: "invalid", id: null, reason: "The presentation view identifier is malformed." };
  return { status: "valid", id: requested[0], reason: "" };
}

export function resolvePresentation(id, { embedded = false, entity = null } = {}) {
  if (typeof id !== "string" || !PRESENTATION_ID.test(id)) return invalid("The presentation view identifier is malformed.");
  const presentation = Object.hasOwn(PRESENTATIONS, id) ? PRESENTATIONS[id] : null;
  if (!presentation) return invalid("The requested presentation is unavailable.");
  if (embedded && presentation.kind !== "room") return invalid("A standalone presentation cannot be requested inside a Room.");
  if (!embedded && presentation.kind === "room") return invalid("A Room-View requires an embedded Room context.");
  if (presentation.kind === "room" && (!entity || !presentation.entityTypes.includes(entity.type) || !presentation.scopes.includes(entity.scope))) {
    return invalid("The selected presentation does not support this entity context.");
  }
  return { status: "valid", presentation, reason: "" };
}