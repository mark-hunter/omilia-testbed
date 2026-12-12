import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import DefaultView from "./DefaultView.vue";
import RoomView from "./RoomView.vue";
import { PRESENTATIONS } from "./presentations/registry.js";

const pumpId = "urn:uuid:50000000-0000-4000-8000-000000000001";
const triageId = "urn:uuid:40000000-0000-4000-8000-000000000001";
const pumpContext = {
  version: "1",
  entity: { type: "device", instance: pumpId, scope: "operational" },
  room: { identity: "!pump:omilia.local", alias: "#room-infusion-pump:omilia.local" },
  theme: "light",
};
const triageContext = {
  version: "1",
  entity: { type: "room", instance: triageId, scope: "clinical" },
  room: { identity: "!triage:omilia.local", alias: "#room-triage:omilia.local" },
  theme: "light",
};
const endpoints = {
  version: 1,
  endpoints: [
    { app: "omilia", url: "http://localhost:8080/", transport: { type: "hash-route", route: "harmonia-navigate" }, pages: [{ id: "collaboration-room", scopes: ["timeline", "information"], entityTypes: ["device", "room"] }] },
    { app: "iris-entity-panel", url: "http://localhost:8093/", transport: { type: "query" }, pages: [{ id: "entity-overview", scopes: ["attributes", "activity"], entityTypes: ["device", "room"] }] },
    { app: "iris-workflow", url: "http://localhost:8094/", transport: { type: "query" }, pages: [{ id: "workflow-activity", scopes: ["tasks", "timeline"], entityTypes: ["device", "room"] }] },
  ],
};

function makeEntity(context) {
  const triage = context.entity.instance === triageId;
  return {
    identity: context.entity.instance,
    type: context.entity.type,
    name: triage ? "Triage Room 1" : "Infusion Pump IP-042",
    status: { label: triage ? "Attention" : "Alarm", severity: triage ? "warning" : "danger" },
    attributes: [{ label: "Location", value: triage ? "Emergency" : "Ward 4B · Bay 3" }],
    observations: [{ id: triage ? "triage-observation" : "pump-observation", timestamp: "2026-12-11T08:14:00Z", text: triage ? "Triage priority review" : "Downstream pressure alert", severity: "warning" }],
    activities: triage
      ? [{ id: "triage-next", title: "Priority review", when: "08:18", summary: "Review the triage queue.", status: "In progress" }]
      : [
        { id: "pump-one", title: "Infusion safety review", when: "08:20", summary: "Confirm the interrupted infusion.", status: "In progress" },
        { id: "pump-two", title: "Tubing replacement", when: "08:35", summary: "Verify replacement tubing.", status: "Pending" },
        { id: "pump-three", title: "Device self-test", when: "07:55", summary: "Review the completed self-test.", status: "Complete" },
      ],
  };
}

function jsonResponse(value) {
  return { ok: true, status: 200, json: async () => value };
}

function installFetch() {
  const fetch = vi.fn(async (requestUrl) => {
    const url = new URL(requestUrl);
    if (url.pathname === "/presentation-endpoints.json") return jsonResponse(endpoints);
    if (url.pathname.startsWith("/api/v1/notes/")) return jsonResponse({ note: "Saved information note", version: 1 });
    if (url.pathname.startsWith("/api/v1/entities/")) {
      const context = url.searchParams.get("type") === "room" ? triageContext : pumpContext;
      return jsonResponse({ entity: makeEntity(context) });
    }
    if (url.pathname.startsWith("/api/v1/tasks/")) return jsonResponse({ tasks: [{ id: "task-1", title: "Verify workflow", status: "Pending", owner: "Care team", due: "09:00" }] });
    throw new Error(`Unexpected request ${url.pathname}`);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function mountRoomView(context, presentation = PRESENTATIONS.OperationalComponentRoomView) {
  return mount(RoomView, {
    attachTo: document.body,
    props: { context, presentation },
    global: { plugins: [PrimeVue] },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/");
});

describe("contextual Room-Views", () => {
  it("renders distinct tab sets and switches tabs inside the same embedded presentation", async () => {
    installFetch();
    const wrapper = mountRoomView(pumpContext);
    await flushPromises();
    const roomElement = wrapper.get(".room-view").element;

    expect(wrapper.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(["Status", "Activities", "Device log", "Maintenance", "Edit"]);
    await wrapper.findAll('[role="tab"]').find((tab) => tab.text() === "Activities").trigger("click");
    await flushPromises();
    expect(wrapper.get(".room-view").element).toBe(roomElement);
    expect(wrapper.text()).toContain("Rotary activity file");
    expect(window.location.search).toBe("");
    wrapper.unmount();

    installFetch();
    const clinical = mountRoomView(triageContext, PRESENTATIONS.ClinicalActivityRoomView);
    await flushPromises();
    expect(clinical.findAll('[role="tab"]').map((tab) => tab.text())).toEqual(["Care activities", "Workflow", "Overview", "Edit"]);
    expect(clinical.text()).toContain("Next action");
    expect(clinical.text()).toContain("Priority review");
    expect(clinical.text()).not.toContain("Device log");
    clinical.unmount();
  });

  it("navigates the rotary stack and resets the default tab when configuration changes", async () => {
    installFetch();
    const wrapper = mountRoomView(pumpContext);
    await flushPromises();
    await wrapper.findAll('[role="tab"]').find((tab) => tab.text() === "Activities").trigger("click");
    await wrapper.get('button[aria-label="Next activity"]').trigger("click");
    expect(wrapper.text()).toContain("2 of 3");
    expect(wrapper.text()).toContain("Tubing replacement");

    await wrapper.setProps({ presentation: { ...PRESENTATIONS.OperationalComponentRoomView, defaultTab: "device-log" } });
    await flushPromises();
    expect(wrapper.find('[role="tab"][aria-selected="true"]').text()).toBe("Device log");
    wrapper.unmount();
  });

  it("preserves the current tab and selected activity when refreshing in the same context", async () => {
    installFetch();
    const wrapper = mountRoomView(pumpContext);
    await flushPromises();
    await wrapper.findAll('[role="tab"]').find((tab) => tab.text() === "Activities").trigger("click");
    await wrapper.get('button[aria-label="Next activity"]').trigger("click");
    await wrapper.get('button[aria-label="Refresh entity information"]').trigger("click");
    await flushPromises();

    expect(wrapper.find('[role="tab"][aria-selected="true"]').text()).toBe("Activities");
    expect(wrapper.text()).toContain("2 of 3");
    expect(wrapper.text()).toContain("Tubing replacement");
    wrapper.unmount();
  });

  it("does not leak entity data when mounting and revisiting different Room contexts", async () => {
    installFetch();
    const pump = mountRoomView(pumpContext);
    await flushPromises();
    expect(pump.text()).toContain("Infusion Pump IP-042");
    pump.unmount();

    installFetch();
    const triage = mountRoomView(triageContext, PRESENTATIONS.ClinicalActivityRoomView);
    await flushPromises();
    expect(triage.text()).toContain("Triage Room 1");
    expect(triage.text()).not.toContain("Infusion Pump IP-042");
    triage.unmount();

    installFetch();
    const revisitedPump = mountRoomView(pumpContext);
    await flushPromises();
    expect(revisitedPump.text()).toContain("Infusion Pump IP-042");
    expect(revisitedPump.text()).not.toContain("Triage Room 1");
    revisitedPump.unmount();
  });

  it("reuses status and observation components in the standalone and Room-View compositions", async () => {
    const fetch = installFetch();
    const query = `?context_version=1&entity_type=device&entity_instance=${encodeURIComponent(pumpId)}&entity_scope=operational&room_id=!pump:omilia.local&room_alias=%23room-infusion-pump:omilia.local`;
    window.history.replaceState({}, "", `/${query}`);
    const standalone = mount(DefaultView, { attachTo: document.body, global: { plugins: [PrimeVue] } });
    await flushPromises();
    expect(standalone.find('[aria-label="Entity identity"]').exists()).toBe(true);
    expect(standalone.text()).toContain("Activity register");
    await standalone.findAll(".panel-tabs button").find((button) => button.text() === "Recent activity").trigger("click");
    await flushPromises();
    expect(standalone.text()).toContain("Downstream pressure alert");
    standalone.unmount();

    const room = mountRoomView(pumpContext);
    await flushPromises();
    expect(room.find('[aria-label="Entity identity"]').exists()).toBe(true);
    await room.findAll('[role="tab"]').find((tab) => tab.text() === "Device log").trigger("click");
    await flushPromises();
    expect(room.text()).toContain("Downstream pressure alert");
    expect(fetch.mock.calls.some(([requestUrl]) => new URL(requestUrl).pathname.startsWith("/api/v1/entities/"))).toBe(true);
    room.unmount();
  });

  it("operates standalone with a validated entity and no Matrix Room", async () => {
    const fetch = installFetch();
    const query = `?context_version=1&entity_type=device&entity_instance=${encodeURIComponent(pumpId)}&entity_scope=operational`;
    window.history.replaceState({}, "", `/${query}`);
    const standalone = mount(DefaultView, { attachTo: document.body, global: { plugins: [PrimeVue] } });
    await flushPromises();

    expect(standalone.text()).toContain("Infusion Pump IP-042");
    expect(standalone.text()).toContain("Activity register");
    expect(standalone.text()).toContain("no Matrix Room required");
    expect(fetch.mock.calls.some(([requestUrl]) => new URL(requestUrl).pathname.startsWith("/api/v1/entities/"))).toBe(true);
    expect(window.location.search).not.toContain("room_id");
    standalone.unmount();
  });

  it("keeps E6 navigation on the validated parent postMessage path", async () => {
    installFetch();
    window.history.replaceState({}, "", "/?host_origin=http%3A%2F%2Flocalhost%3A8080");
    const postMessage = vi.spyOn(window.parent, "postMessage").mockImplementation(() => {});
    const wrapper = mountRoomView(pumpContext);
    await flushPromises();
    await wrapper.get('button[aria-label="Open Omilia collaboration context"]').trigger("click");
    await flushPromises();

    expect(postMessage).toHaveBeenCalledTimes(1);
    expect(postMessage.mock.calls[0][1]).toBe("http://localhost:8080");
    expect(postMessage.mock.calls[0][0]).toMatchObject({ type: "harmonia.navigation.request", context: { target: { app: "omilia" } } });
    wrapper.unmount();
  });
});