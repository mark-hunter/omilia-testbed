const PUMP_ID = "urn:uuid:50000000-0000-4000-8000-000000000001";
const TRIAGE_ID = "urn:uuid:40000000-0000-4000-8000-000000000001";
const WARD_ID = "urn:uuid:60000000-0000-4000-8000-000000000001";

const records = [
  {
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
      activities: [
        { id: "infusion-safety-review", title: "Infusion safety review", when: "08:20", summary: "Confirm the interrupted infusion and assess the occlusion alert.", status: "In progress" },
        { id: "tubing-replacement", title: "Tubing replacement", when: "08:35", summary: "Verify replacement tubing before resuming the infusion.", status: "Pending" },
        { id: "device-self-test", title: "Device self-test", when: "07:55", summary: "Review the completed device self-test result.", status: "Complete" },
      ],
    },
  },
  {
    identity: PUMP_ID,
    type: "device",
    scope: "clinical",
    entity: {
      type: "device",
      name: "Infusion Pump IP-042",
      status: { label: "Review", severity: "warning" },
      attributes: [
        { label: "Clinical location", value: "Ward 4B · Bay 3" },
        { label: "Associated activity", value: "Infusion safety review" },
      ],
      observations: [
        { id: "pump-clinical-1", timestamp: "2026-12-11T08:20:00Z", text: "Clinical team notified of interrupted infusion", severity: "warning" },
        { id: "pump-clinical-2", timestamp: "2026-12-11T08:16:00Z", text: "Patient safety check requested", severity: "info" },
      ],
      activities: [
        { id: "patient-safety-check", title: "Patient safety check", when: "08:25", summary: "Confirm the patient assessment following the interrupted infusion.", status: "In progress" },
        { id: "clinical-handover", title: "Clinical handover", when: "08:40", summary: "Share the device alert and review outcome with the ward team.", status: "Pending" },
      ],
    },
  },
  {
    identity: PUMP_ID,
    type: "device",
    scope: "organisational",
    entity: {
      type: "device",
      name: "Infusion Pump IP-042",
      status: { label: "Service review", severity: "info" },
      attributes: [
        { label: "Organisation", value: "Northstar Hospital" },
        { label: "Service owner", value: "Clinical engineering" },
        { label: "Maintenance window", value: "Today · 12:00–14:00" },
      ],
      observations: [
        { id: "pump-org-1", timestamp: "2026-12-11T08:25:00Z", text: "Maintenance review opened", severity: "info" },
      ],
    },
  },
  {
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
      activities: [
        { id: "triage-priority-review", title: "Priority review", when: "08:18", summary: "Review the flagged triage queue and confirm its priority order.", status: "In progress" },
        { id: "assessment-station", title: "Assessment station", when: "08:05", summary: "Confirm the station is ready for the next arrival.", status: "Ready" },
      ],
    },
  },
  {
    identity: WARD_ID,
    type: "location",
    scope: "clinical",
    entity: {
      type: "location",
      name: "Ward 4B",
      status: { label: "Open", severity: "success" },
      attributes: [
        { label: "Organisation", value: "Northstar Hospital" },
        { label: "Location type", value: "Inpatient ward" },
        { label: "Collaboration Room", value: "No Agora-managed Room is configured" },
      ],
      observations: [
        { id: "ward-1", timestamp: "2026-12-11T08:30:00Z", text: "Ward operations review available", severity: "info" },
      ],
    },
  },
];

const entities = new Map(records.map((record) => [`${record.identity}:${record.scope}`, record]));
const identities = new Map(records.map((record) => [record.identity, record.type]));

const tasks = new Map([
  [`${PUMP_ID}:operational`, [
    { id: "pump-review", title: "Verify infusion safety", status: "In progress", owner: "Clinical engineering", due: "2026-12-11T09:00:00Z" },
    { id: "pump-follow-up", title: "Confirm replacement tubing", status: "Pending", owner: "Ward 4B team", due: "2026-12-11T10:00:00Z" },
  ]],
  [`${PUMP_ID}:clinical`, [
    { id: "pump-clinical-review", title: "Document patient safety review", status: "In progress", owner: "Clinical team", due: "2026-12-11T09:15:00Z" },
  ]],
  [`${TRIAGE_ID}:clinical`, [
    { id: "triage-queue-review", title: "Review triage queue", status: "Pending", owner: "Emergency assessment", due: "2026-12-11T08:45:00Z" },
  ]],
  [`${WARD_ID}:clinical`, [
    { id: "ward-rounds", title: "Prepare Ward 4B review", status: "In progress", owner: "Ward team", due: "2026-12-11T11:00:00Z" },
  ]],
]);

export function findEntity(identity, scope) {
  if (scope) return entities.get(`${identity}:${scope}`) || null;
  return records.find((record) => record.identity === identity) || null;
}

export function hasEntityIdentity(identity) {
  return identities.has(identity);
}

export function getEntityType(identity) {
  return identities.get(identity) || null;
}

export function findTasks(identity, scope) {
  return tasks.get(`${identity}:${scope}`) || null;
}