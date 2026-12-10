import { afterEach, describe, expect, it, vi } from "vitest";
import { mount, flushPromises } from "@vue/test-utils";
import PrimeVue from "primevue/config";
import App from "./App.vue";

const pump = "urn:uuid:50000000-0000-4000-8000-000000000001";
const triage = "urn:uuid:40000000-0000-4000-8000-000000000001";
const pumpContext = "?context_version=1&entity_type=device&entity_instance=" + encodeURIComponent(pump) +
  "&entity_scope=operational&room_id=!pump:omilia.local&room_alias=%23room-infusion-pump:omilia.local";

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

function mountApp() {
  return mount(App, { attachTo: document.body, global: { plugins: [PrimeVue] } });
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  window.history.replaceState({}, "", "/");
});

describe("Iris entity panel", () => {
  it("shows valid simulated entity information and ignores unsolicited postMessage data", async () => {
    window.history.replaceState({}, "", `/${pumpContext}`);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(entity(pump, "Infusion Pump IP-042"))));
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
});