import { describe, expect, it, vi } from "vitest";
import { deserializeNavigationContext, parseEndpointRegistry } from "../../harmonia-navigation-contract/navigation-contract.js";
import {
  createPresentationContext,
  hostOriginForEmbedding,
  loadPresentationEndpoints,
  navigateWithContext,
  originForLocation,
  parseNavigationContext,
  returnUrl,
  serializeScopeChange,
  sourcePresentationFor,
  validatePageContext,
} from "./navigation.js";

const entity = { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "clinical" };
const endpoints = parseEndpointRegistry({
  version: 1,
  endpoints: [
    { app: "omilia", url: "http://localhost:8080/", transport: { type: "hash-route", route: "harmonia-navigate" }, pages: [{ id: "collaboration-room", scopes: ["timeline", "information"], entityTypes: ["device"] }] },
    { app: "iris-entity-panel", url: "http://localhost:8093/", transport: { type: "query" }, pages: [{ id: "entity-overview", scopes: ["attributes", "activity"], entityTypes: ["device"] }] },
    { app: "iris-workflow", url: "http://localhost:8094/", transport: { type: "query" }, pages: [{ id: "workflow-activity", scopes: ["tasks", "timeline"], entityTypes: ["device"] }] },
  ],
}, ["http://localhost:8080", "http://localhost:8093", "http://localhost:8094"]);

const context = createPresentationContext(
  { app: "iris-entity-panel", entity, ui: { page: "entity-overview", scope: "activity" } },
  { app: "omilia", entity, ui: { page: "collaboration-room", scope: "timeline" } },
);

describe("Iris navigation contract integration", () => {
  it("parses deep links, rejects duplicate or malformed context, and validates the endpoint/page", () => {
    const encoded = new URLSearchParams({ hnc: "invalid!" }).toString();
    expect(parseNavigationContext(`?${encoded}`).status).toBe("invalid");
    expect(parseNavigationContext("?hnc=one&hnc=two")).toMatchObject({ status: "invalid", context: null });
    expect(validatePageContext(context, endpoints, "http://localhost:8093")).toEqual(context);
    expect(() => validatePageContext(context, endpoints, "http://localhost:8094")).toThrow(/different presentation/);
    expect(originForLocation({ origin: "null", href: "http://localhost:8093/?host_origin=http%3A%2F%2Flocalhost%3A8080" })).toBe("http://localhost:8093");
    expect(validatePageContext(context, endpoints, { origin: "null", href: "http://localhost:8093/" })).toEqual(context);
  });

  it("preserves source and entity in return links and replaces only the selected presentation scope", () => {
    const url = new URL(returnUrl(context, endpoints));
    const returned = deserializeNavigationContext(new URLSearchParams(url.hash.split("?")[1]).get("hnc"));
    expect(returned.target.app).toBe("omilia");
    expect(returned.target.entity.instance).toBe(entity.instance);
    expect(returned.target.ui).toEqual({ page: "collaboration-room", scope: "timeline" });

    const changed = deserializeNavigationContext(serializeScopeChange(context, "attributes"));
    expect(changed.target.entity).toEqual(entity);
    expect(changed.target.ui.scope).toBe("attributes");
  });

  it("normalizes source page context to a page and scope registered for the current Iris endpoint", () => {
    expect(sourcePresentationFor(endpoints, "iris-entity-panel", "entity-overview", "activity")).toEqual({
      page: "entity-overview",
      scope: "activity",
    });
    expect(sourcePresentationFor(endpoints, "iris-workflow", "entity-overview", "attributes")).toEqual({
      page: "workflow-activity",
      scope: "tasks",
    });
    expect(() => sourcePresentationFor(endpoints, "unknown-app", "entity-overview", "attributes")).toThrow(/not registered/);
  });

  it("identifies registry fetch failures without losing their diagnostic cause", async () => {
    const fetchFailure = new TypeError("Failed to fetch");
    await expect(loadPresentationEndpoints(vi.fn().mockRejectedValue(fetchFailure)))
      .rejects.toMatchObject({ message: "Presentation registry is unavailable (Failed to fetch)", cause: fetchFailure });
  });

  it("posts embedded requests only to the allowlisted Omilia host origin", () => {
    const parentWindow = { postMessage: vi.fn() };
    expect(hostOriginForEmbedding("?host_origin=http%3A%2F%2Flocalhost%3A8080", endpoints)).toBe("http://localhost:8080");
    expect(hostOriginForEmbedding("?host_origin=https%3A%2F%2Fevil.example", endpoints)).toBeNull();

    expect(navigateWithContext(context, endpoints, {
      embedded: true,
      hostOrigin: "http://localhost:8080",
      parentWindow,
    })).toEqual({ transport: "postMessage" });
    expect(parentWindow.postMessage).toHaveBeenCalledTimes(1);
    expect(parentWindow.postMessage.mock.calls[0][1]).toBe("http://localhost:8080");
    expect(() => navigateWithContext(context, endpoints, {
      embedded: true,
      hostOrigin: "https://evil.example",
      parentWindow,
    })).toThrow(/not an allowed Omilia origin/);
  });
});