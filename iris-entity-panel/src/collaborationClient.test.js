import { afterEach, describe, expect, it, vi } from "vitest";
import { hostOriginFromLocation, publishToOmilia, PUBLICATION_MESSAGE_TYPE, PUBLICATION_RESULT_TYPE } from "./collaborationClient.js";

const request = {
  contract: "harmonia.collaboration-publication",
  version: "1",
  publicationId: "223e4567-e89b-42d3-a456-426614174000",
  operationId: "123e4567-e89b-42d3-a456-426614174000",
  operationVersion: 2,
  entity: { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" },
  targetRoomId: "!pump:omilia.local",
  intent: "notify",
};

afterEach(() => {
  vi.restoreAllMocks();
  window.history.replaceState({}, "", "/");
});

describe("Omilia publication bridge", () => {
  it("accepts only a valid configured host origin", () => {
    expect(hostOriginFromLocation({ search: "?host_origin=http%3A%2F%2Flocalhost%3A8080" })).toBe("http://localhost:8080");
    expect(hostOriginFromLocation({ search: "?host_origin=https%3A%2F%2Fuser%3Apass%40host.example" })).toBeNull();
    expect(hostOriginFromLocation({ search: "?host_origin=javascript%3Aalert(1)" })).toBeNull();
  });

  it("publishes through the parent and accepts only its matching publication response", async () => {
    const listeners = new Map();
    const parent = { postMessage: vi.fn() };
    const frame = {
      parent,
      setTimeout,
      clearTimeout,
      addEventListener: (type, listener) => listeners.set(type, listener),
      removeEventListener: (type, listener) => listeners.delete(type),
    };
    const result = {
      contract: "harmonia.collaboration-publication",
      version: "1",
      publicationId: request.publicationId,
      status: "published",
      message: "Published to the associated Room.",
      eventId: "$event",
    };

    const pending = publishToOmilia(request, { hostOrigin: "http://localhost:8080", windowObject: frame, timeoutMs: 1000 });
    expect(parent.postMessage).toHaveBeenCalledWith({ type: PUBLICATION_MESSAGE_TYPE, request }, "http://localhost:8080");
    const onMessage = listeners.get("message");
    onMessage({ source: {}, origin: "http://localhost:8080", data: { type: PUBLICATION_RESULT_TYPE, result } });
    onMessage({ source: parent, origin: "https://attacker.example", data: { type: PUBLICATION_RESULT_TYPE, result } });
    onMessage({ source: parent, origin: "http://localhost:8080", data: { type: PUBLICATION_RESULT_TYPE, result } });

    await expect(pending).resolves.toMatchObject({ status: "published", eventId: "$event" });
    expect(listeners.has("message")).toBe(false);
  });

  it("reports an unknown outcome after timeout so retry can retain the same publication ID", async () => {
    const frame = {
      parent: { postMessage: vi.fn() },
      setTimeout,
      clearTimeout,
      addEventListener: () => {},
      removeEventListener: () => {},
    };

    await expect(publishToOmilia(request, { hostOrigin: "http://localhost:8080", windowObject: frame, timeoutMs: 1 }))
      .rejects.toThrow(/same publication ID/);
  });
});