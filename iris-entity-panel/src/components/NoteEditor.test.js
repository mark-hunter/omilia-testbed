import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import PrimeVue from "primevue/config";

const noteApi = vi.hoisted(() => ({ fetchNote: vi.fn(), saveNote: vi.fn() }));
const collaboration = vi.hoisted(() => ({ hostOriginFromLocation: vi.fn(), publishToOmilia: vi.fn() }));
vi.mock("../noteClient.js", () => noteApi);
vi.mock("../collaborationClient.js", () => collaboration);

import NoteEditor from "./NoteEditor.vue";

const pump = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" };
let authoritative;
let idSequence;

function mountEditor(props = {}) {
  return mount(NoteEditor, {
    props: { entity: pump, roomId: "!pump:omilia.local", canPublish: true, ...props },
    global: { plugins: [PrimeVue] },
  });
}

beforeEach(() => {
  authoritative = { note: "Existing operational note", version: 1 };
  idSequence = 0;
  vi.stubGlobal("crypto", { randomUUID: () => [
    "123e4567-e89b-42d3-a456-426614174000",
    "223e4567-e89b-42d3-a456-426614174000",
    "323e4567-e89b-42d3-a456-426614174000",
  ][idSequence++] });
  noteApi.fetchNote.mockImplementation(async () => ({ ...authoritative }));
  noteApi.saveNote.mockImplementation(async (_entity, operation) => {
    authoritative = { note: operation.note, version: operation.expectedVersion + 1 };
    return { ...authoritative, operationId: operation.operationId };
  });
  collaboration.hostOriginFromLocation.mockReturnValue("http://localhost:8080");
  collaboration.publishToOmilia.mockImplementation(async (request) => ({
    publicationId: request.publicationId,
    status: "published",
    message: "Published to the associated Room.",
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("structured note editor", () => {
  it("saves authoritatively without requesting conversation publication and reloads the value", async () => {
    const wrapper = mountEditor({ canPublish: false });
    await flushPromises();
    await wrapper.get('textarea[aria-label="Operational note"]').setValue("Replacement tubing verified");
    await wrapper.get("button").trigger("click");
    await flushPromises();

    expect(noteApi.saveNote).toHaveBeenCalledWith(pump, {
      operationId: "123e4567-e89b-42d3-a456-426614174000",
      expectedVersion: 1,
      note: "Replacement tubing verified",
    });
    expect(authoritative).toEqual({ note: "Replacement tubing verified", version: 2 });
    expect(collaboration.publishToOmilia).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Information saved (version 2)");
    wrapper.unmount();

    const refreshed = mountEditor({ canPublish: false });
    await flushPromises();
    expect(refreshed.get('textarea[aria-label="Operational note"]').element.value).toBe("Replacement tubing verified");
    refreshed.unmount();
  });

  it("preserves unsaved input when a standalone context refresh replaces an equivalent entity object", async () => {
    const wrapper = mountEditor({ canPublish: false });
    await flushPromises();
    await wrapper.get('textarea[aria-label="Operational note"]').setValue("Unsaved text survives a context refresh");

    await wrapper.setProps({ entity: { ...pump } });
    await flushPromises();

    expect(noteApi.fetchNote).toHaveBeenCalledTimes(1);
    expect(wrapper.get('textarea[aria-label="Operational note"]').element.value).toBe("Unsaved text survives a context refresh");
    wrapper.unmount();
  });

  it("saves first and sends a concise notification request separately", async () => {
    const wrapper = mountEditor();
    await flushPromises();
    await wrapper.get('textarea[aria-label="Operational note"]').setValue("Replacement tubing verified");
    await wrapper.findAll("button").find((button) => button.text().includes("Save and notify")).trigger("click");
    await flushPromises();

    expect(noteApi.saveNote).toHaveBeenCalledTimes(1);
    expect(collaboration.publishToOmilia).toHaveBeenCalledWith(expect.objectContaining({
      publicationId: "223e4567-e89b-42d3-a456-426614174000",
      operationId: "123e4567-e89b-42d3-a456-426614174000",
      operationVersion: 2,
      targetRoomId: "!pump:omilia.local",
      intent: "notify",
    }), expect.objectContaining({ hostOrigin: "http://localhost:8080" }));
    expect(wrapper.text()).toContain("Information saved (version 2)");
    expect(wrapper.text()).toContain("Published to the associated Room");
    wrapper.unmount();
  });

  it("keeps user commentary separate from the structured information modification", async () => {
    const wrapper = mountEditor();
    await flushPromises();
    await wrapper.get('textarea[aria-label="Operational note"]').setValue("Replacement tubing verified");
    await wrapper.get('textarea[aria-label="Comment to Room"]').setValue("Ready for operational review.");
    await wrapper.findAll("button").find((button) => button.text().includes("Save and comment")).trigger("click");
    await flushPromises();

    expect(noteApi.saveNote).toHaveBeenCalledWith(pump, expect.objectContaining({ note: "Replacement tubing verified" }));
    expect(collaboration.publishToOmilia).toHaveBeenCalledWith(expect.objectContaining({ intent: "comment", comment: "Ready for operational review." }), expect.anything());
    expect(JSON.stringify(collaboration.publishToOmilia.mock.calls[0][0])).not.toContain("Replacement tubing verified");
    wrapper.unmount();
  });

  it("reports publication failure separately and retries with the same publication ID", async () => {
    collaboration.publishToOmilia
      .mockRejectedValueOnce(new Error("Publication outcome is unknown"))
      .mockImplementationOnce(async (request) => ({ publicationId: request.publicationId, status: "published", message: "Published after retry." }));
    const wrapper = mountEditor();
    await flushPromises();
    await wrapper.findAll("button").find((button) => button.text().includes("Save and notify")).trigger("click");
    await flushPromises();
    expect(wrapper.text()).toContain("Information saved (version 2)");
    expect(wrapper.text()).toContain("Information remains saved. Collaboration publication failed");

    await wrapper.findAll("button").find((button) => button.text().includes("Retry publication")).trigger("click");
    await flushPromises();
    expect(noteApi.saveNote).toHaveBeenCalledTimes(1);
    expect(collaboration.publishToOmilia.mock.calls[1][0].publicationId).toBe(collaboration.publishToOmilia.mock.calls[0][0].publicationId);
    expect(wrapper.text()).toContain("Published after retry");
    wrapper.unmount();
  });

  it("does not attempt publication when authoritative persistence fails", async () => {
    noteApi.saveNote.mockRejectedValueOnce(new Error("Information service unavailable"));
    const wrapper = mountEditor();
    await flushPromises();
    await wrapper.get('textarea[aria-label="Operational note"]').setValue("A change that must not publish");
    await wrapper.findAll("button").find((button) => button.text().includes("Save and notify")).trigger("click");
    await flushPromises();

    expect(collaboration.publishToOmilia).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Information was not saved");
    expect(wrapper.text()).not.toContain("Information saved");
    wrapper.unmount();
  });

  it("keeps editing available in standalone mode without exposing publication actions", async () => {
    const wrapper = mountEditor({ canPublish: false, roomId: "" });
    await flushPromises();
    await wrapper.get('textarea[aria-label="Operational note"]').setValue("Standalone edit without Room context");
    await wrapper.get("button").trigger("click");
    await flushPromises();

    expect(noteApi.saveNote).toHaveBeenCalledTimes(1);
    expect(collaboration.publishToOmilia).not.toHaveBeenCalled();
    expect(wrapper.text()).toContain("Standalone Iris");
    expect(wrapper.findAll("button").map((button) => button.text())).toEqual(["Save"]);
    wrapper.unmount();
  });
});