const PUMP_ID = "urn:uuid:50000000-0000-4000-8000-000000000001";
const TRIAGE_ID = "urn:uuid:40000000-0000-4000-8000-000000000001";

const entities = new Map([
  [PUMP_ID, {
    identity: PUMP_ID,
    type: "device",
    scope: "operational",
    entity: {
      type: "device",
      name: "Infusion Pump IP-042",
      status: { label: "Alarm", severity: "danger" },
      attributes: [
        { label: "Location", value: "Ward 4B · Bay 3" },
        { label: "Infusion state", value: "Paused · occlusion alert" },
        { label: "Battery", value: "82%" },
        { label: "Last observation", value: "08:14 local" },
      ],
      observations: [
        { id: "pump-1", timestamp: "2026-12-11T08:14:00Z", text: "Downstream pressure threshold exceeded", severity: "critical" },
        { id: "pump-2", timestamp: "2026-12-11T08:10:00Z", text: "Infusion paused by device safety check", severity: "warning" },
        { id: "pump-3", timestamp: "2026-12-11T07:55:00Z", text: "Self-test completed", severity: "info" },
      ],
    },
  }],
  [TRIAGE_ID, {
    identity: TRIAGE_ID,
    type: "room",
    scope: "clinical",
    entity: {
      type: "room",
      name: "Triage Room 1",
      status: { label: "Attention", severity: "warning" },
      attributes: [
        { label: "Location", value: "Northstar Hospital · Emergency" },
        { label: "Queue", value: "4 people waiting" },
        { label: "Assigned team", value: "Emergency assessment" },
        { label: "Last observation", value: "08:18 local" },
      ],
      observations: [
        { id: "triage-1", timestamp: "2026-12-11T08:18:00Z", text: "Room marked for priority review", severity: "warning" },
        { id: "triage-2", timestamp: "2026-12-11T08:05:00Z", text: "Assessment station ready", severity: "info" },
      ],
    },
  }],
]);

export function findEntity(identity) {
  return entities.get(identity) || null;
}