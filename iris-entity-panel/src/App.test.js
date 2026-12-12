import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import App from "./App.vue";
import { deserializeNavigationContext, serializeNavigationContext } from "../../harmonia-navigation-contract/navigation-contract.js";

const pump = "urn:uuid:50000000-0000-4000-8000-000000000001";
const triage = "urn:uuid:40000000-0000-4000-8000-000000000001";
const pumpContext = "?context_version=1&entity_type=device&entity_instance=" + encodeURIComponent(pump) +
  "&entity_scope=operational&room_id=!pump:omilia.local&room_alias=%23room-infusion-pump:omilia.local";
const pumpStandaloneContext = "?context_version=1&entity_type=device&entity_instance=" + encodeURIComponent(pump) +
  "&entity_scope=operational";
const workflowMode = Number(window.location.port || 8093) === 8094;
const currentApp = workflowMode ? "iris-workflow" : "iris-entity-panel";
const currentPage = workflowMode ? "workflow-activity" : "entity-overview";
const currentScope = workflowMode ? "tasks" : "activity";
const endpointRegistry = {
  version: 1,
  endpoints: [
    { app: "omilia", url: "http://localhost:8080/", transport: { type: "hash-route", route: "harmonia-navigate" }, pages: [{ id: "collaboration-room", scopes: ["timeline", "information"], entityTypes: ["device", "room", "location"] }] },
    { app: "iris-entity-panel", url: "http://localhost:8093/", transport: { type: "query" }, pages: [{ id: "entity-overview", scopes: ["attributes", "activity"], entityTypes: ["device", "room", "location"] }] },
    { app: "iris-workflow", url: "http://localhost:8094/", transport: { type: "query" }, pages: [{ id: "workflow-activity", scopes: ["tasks", "timeline"], entityTypes: ["device", "room", "location"] }] },
  ],
};

function entity(identity, name) {
  return {
    identity,
    type: identity === pump ? "device" : "room",
    name,
    status: { label: "Ready", severity: "success" },
    attributes: [{ label: "Location", value: "Test location" }],
    observations: [{ id: "observation-1", timestamp: "2026-12-11T08:00:00Z", text: "Test observation", severity: "info" }],
  };
}

function response(value) {
  return { ok: true, status: 200, json: async () => ({ entity: value }) };
}

function jsonResponse(value) {
  return { ok: true, status: 200, json: async () => value };
}

function navigationContext(entity = { type: "device", instance: pump, scope: "clinical" }, page = currentPage, scope = currentScope) {
  return {
    contract: "harmonia.navigation",
    version: 1,
    target: { app: currentApp, entity, ui: { page, scope } },
    source: {
      app: "omilia",
      entity: { type: "device", instance: pump, scope: "clinical" },
      ui: { page: "collaboration-room", scope: "timeline" },
    },
  };
}

function navigationFetch(entityResult = entity(pump, "Infusion Pump IP-042")) {
  return vi.fn(async (requestUrl) => {
    const url = new URL(requestUrl);
    if (url.pathname === "/presentation-endpoints.json") return jsonResponse(endpointRegistry);
    if (url.pathname.startsWith("/api/v1/notes/")) return jsonResponse({ note: "Saved information note", version: 1 });
    if (url.pathname.startsWith("/api/v1/tasks/")) return jsonResponse({ tasks: [{ id: "pump-review", title: "Verify infusion safety", status: "In progress", owner: "Clinical engineering", due: "2026-12-11T09:00:00Z" }] });
    return response(entityResult);
  });
}

function mountApp() {
  return mount(App, { attachTo: document.body, global: { plugins: [PrimeVue] } });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/");
});

describe("Iris entity panel", () => {
  it("shows valid simulated entity information and ignores unsolicited postMessage data", async () => {
    window.history.replaceState({}, "", `/${pumpContext}`);
    vi.stubGlobal("fetch", vi.fn(async (requestUrl) => new URL(requestUrl).pathname.startsWith("/api/v1/notes/")
      ? jsonResponse({ note: "Saved information note", version: 1 })
      : response(entity(pump, "Infusion Pump IP-042"))));
    const wrapper = mountApp();
    await flushPromises();

    expect(wrapper.text()).toContain("Infusion Pump IP-042");
    expect(wrapper.text()).toContain("Test location");
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://attacker.example",
      data: { entity_instance: triage, room_id: "!other:omilia.local" },
    }));
    await flushPromises();
    expect(wrapper.text()).toContain("Infusion Pump IP-042");
    expect(wrapper.text()).not.toContain("Triage Room 1");
    wrapper.unmount();
  });

  it("does not fetch when standalone context is missing", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const wrapper = mountApp();
    await flushPromises();
    expect(wrapper.text()).toContain("Choose an entity");
    expect(fetch).not.toHaveBeenCalled();
    wrapper.unmount();
  });

  it("keeps the most recently selected Room when an earlier request resolves late", async () => {
    window.history.replaceState({}, "", `/${pumpContext}`);
    const requests = [];
    vi.stubGlobal("fetch", vi.fn((url, options) => new Promise((resolve) => requests.push({ url, options, resolve }))));
    const wrapper = mountApp();
    expect(requests).toHaveLength(1);

    await wrapper.get('select[aria-label="Entity type"]').setValue("room");
    await wrapper.get("form").trigger("submit");
    expect(requests).toHaveLength(2);
    expect(requests[0].options.signal.aborted).toBe(true);

    requests[1].resolve(response(entity(triage, "Triage Room 1")));
    await flushPromises();
    requests[0].resolve(response(entity(pump, "Infusion Pump IP-042")));
    await flushPromises();
    expect(wrapper.text()).toContain("Triage Room 1");
    expect(wrapper.text()).not.toContain("Infusion Pump IP-042");
    wrapper.unmount();
  });

  it("keeps an unsaved note draft mounted when the same standalone context refreshes", async () => {
    window.history.replaceState({}, "", `/${pumpStandaloneContext}`);
    const fetch = navigationFetch(entity(pump, "Infusion Pump IP-042"));
    vi.stubGlobal("fetch", fetch);
    const wrapper = mountApp();
    await flushPromises();
    const editor = wrapper.get('textarea[aria-label="Operational note"]');
    await editor.setValue("Unsaved draft survives refresh");

    await wrapper.get('button[aria-label="Refresh entity information"]').trigger("click");
    await flushPromises();

    expect(wrapper.get('textarea[aria-label="Operational note"]').element.value).toBe("Unsaved draft survives refresh");
    expect(fetch.mock.calls.filter(([url]) => new URL(url).pathname.startsWith("/api/v1/notes/")).length).toBe(1);
    wrapper.unmount();
  });

  it("interprets a contextual deep link, preserves its source, and updates UI scope in the URL", async () => {
    const context = navigationContext();
    window.history.replaceState({}, "", `/?hnc=${serializeNavigationContext(context)}`);
    const fetch = navigationFetch(entity(pump, "Infusion Pump IP-042"));
    vi.stubGlobal("fetch", fetch);
    const wrapper = mountApp();
    await flushPromises();

    expect(wrapper.text()).toContain(currentPage === "workflow-activity" ? "Workflow activity" : "Entity overview");
    expect(wrapper.text()).toContain("Infusion Pump IP-042");
    expect(wrapper.text()).toContain("Source: omilia · collaboration-room / timeline");
    expect(wrapper.get(".source-context a").attributes("href")).toContain("#/harmonia-navigate?hnc=");

    const nextScope = workflowMode ? "timeline" : "attributes";
    await wrapper.findAll(".panel-tabs button").find((button) => button.text() === (workflowMode ? "Timeline" : "Attributes")).trigger("click");
    const updated = deserializeNavigationContext(new URLSearchParams(window.location.search).get("hnc"));
    expect(updated.target.entity.instance).toBe(pump);
    expect(updated.target.ui.scope).toBe(nextScope);
    wrapper.unmount();
  });

  it("shows a workflow presentation from the independent Iris endpoint", async () => {
    if (!workflowMode) return;
    const context = navigationContext();
    window.history.replaceState({}, "", `/?hnc=${serializeNavigationContext(context)}`);
    const fetch = navigationFetch(entity(pump, "Infusion Pump IP-042"));
    vi.stubGlobal("fetch", fetch);
    const wrapper = mountApp();
    await flushPromises();

    expect(wrapper.text()).toContain("Verify infusion safety");
    expect(fetch.mock.calls.some(([url]) => new URL(url).pathname.startsWith("/api/v1/tasks/"))).toBe(true);
    wrapper.unmount();
  });

  it.each(["standalone", "launched from Omilia"]) ("opens the associated Omilia Room when entered %s", async (entryPath) => {
    const url = entryPath === "standalone"
      ? `/${pumpStandaloneContext}`
      : `/?hnc=${serializeNavigationContext(navigationContext())}`;
    window.history.replaceState({}, "", url);
    vi.stubGlobal("fetch", navigationFetch(entity(pump, "Infusion Pump IP-042")));
    const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
    const wrapper = mountApp();
    await flushPromises();

    expect(wrapper.text()).toContain("Infusion Pump IP-042");
    if (entryPath === "standalone") expect(wrapper.text()).toContain("no Matrix Room required");
    await wrapper.get('button[aria-label="Open Omilia collaboration context"]').trigger("click");
    await flushPromises();

    expect(assign).toHaveBeenCalledTimes(1);
    const destination = new URL(assign.mock.calls[0][0]);
    const encoded = destination.searchParams.get("hnc") || new URLSearchParams(destination.hash.split("?")[1]).get("hnc");
    const requested = deserializeNavigationContext(encoded);
    expect(requested.target).toEqual({
      app: "omilia",
      entity: { type: "device", instance: pump, scope: entryPath === "standalone" ? "operational" : "clinical" },
      ui: { page: "collaboration-room", scope: "timeline" },
    });
    expect(requested.source.app).toBe(currentApp);
    expect(requested.source.ui.page).toBe(workflowMode ? "workflow-activity" : "entity-overview");
    expect(requested.source.ui.scope).toBe(entryPath === "standalone" ? (workflowMode ? "tasks" : "attributes") : currentScope);
    if (entryPath === "standalone") {
      expect(requested.source.returnTo).toBeUndefined();
    } else {
      expect(requested.source.returnTo).toMatchObject({
        app: "omilia",
        entity: { type: "device", instance: pump, scope: "clinical" },
        ui: { page: "collaboration-room", scope: "timeline" },
      });
    }
    wrapper.unmount();
  });

  it("reports a blocked presentation registry request without hiding loaded entity data", async () => {
    window.history.replaceState({}, "", `/?${pumpContext.slice(1)}`);
    vi.stubGlobal("fetch", vi.fn(async (requestUrl) => {
      const path = new URL(requestUrl).pathname;
      if (path === "/presentation-endpoints.json") throw new TypeError("Failed to fetch");
      if (path.startsWith("/api/v1/notes/")) return jsonResponse({ note: "Saved information note", version: 1 });
      return response(entity(pump, "Infusion Pump IP-042"));
    }));
    const wrapper = mountApp();
    await flushPromises();

    await wrapper.get('button[aria-label="Open Omilia collaboration context"]').trigger("click");
    await flushPromises();

    expect(wrapper.text()).toContain("Presentation registry is unavailable");
    expect(wrapper.text()).toContain("Infusion Pump IP-042");
    wrapper.unmount();
  });

  it("rejects malformed or unsupported context without fetching an entity", async () => {
    window.history.replaceState({}, "", "/?hnc=not-base64!");
    const malformedFetch = vi.fn();
    vi.stubGlobal("fetch", malformedFetch);
    const malformed = mountApp();
    await flushPromises();
    expect(malformed.text()).toContain("Invalid navigation context");
    expect(malformedFetch).not.toHaveBeenCalled();
    malformed.unmount();

    const unsupported = navigationContext(undefined, "unsupported-page", currentScope);
    window.history.replaceState({}, "", `/?hnc=${serializeNavigationContext(unsupported)}`);
    const unsupportedFetch = navigationFetch();
    vi.stubGlobal("fetch", unsupportedFetch);
    const wrapper = mountApp();
    await flushPromises();
    expect(wrapper.text()).toContain("Unsupported page");
    expect(unsupportedFetch.mock.calls.some(([url]) => new URL(url).pathname.startsWith("/api/v1/entities/"))).toBe(false);
    wrapper.unmount();
  });
});