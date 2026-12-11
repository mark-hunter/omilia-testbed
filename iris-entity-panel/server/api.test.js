import { describe, expect, it } from "vitest";
import { handleEntityRequest, handleTasksRequest } from "./api.mjs";

const pump = "urn:uuid:50000000-0000-4000-8000-000000000001";
const triage = "urn:uuid:40000000-0000-4000-8000-000000000001";
const ward = "urn:uuid:60000000-0000-4000-8000-000000000001";

function request(identity, params = {}) {
  const url = new URL(`http://localhost/api/v1/entities/${encodeURIComponent(identity)}`);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return url;
}

describe("simulated entity API", () => {
  it("returns the requested entity projection for matching identity, type, and scope", async () => {
    const response = await handleEntityRequest("GET", request(pump, { type: "device", scope: "operational" }), "null");
    expect(response.status).toBe(200);
    expect(response.body.entity.name).toBe("Infusion Pump IP-042");
    expect(response.body.entity.activities).toHaveLength(3);
    expect(response.headers["Access-Control-Allow-Origin"]).toBe("null");
    expect(response.headers["Cache-Control"]).toBe("no-store");
  });

  it("rejects missing and malformed context", async () => {
    expect((await handleEntityRequest("GET", request(pump))).status).toBe(400);
    expect((await handleEntityRequest("GET", request("invalid", { type: "device", scope: "operational" }))).status).toBe(400);
  });

  it("returns forbidden for an unsupported information projection", async () => {
    expect((await handleEntityRequest("GET", request(triage, { type: "room", scope: "operational" }))).status).toBe(403);
  });

  it("returns distinct functional projections for one canonical entity", async () => {
    const operational = await handleEntityRequest("GET", request(pump, { type: "device", scope: "operational" }));
    const clinical = await handleEntityRequest("GET", request(pump, { type: "device", scope: "clinical" }));
    const organisational = await handleEntityRequest("GET", request(pump, { type: "device", scope: "organisational" }));
    expect(operational.body.entity.identity).toBe(pump);
    expect(clinical.body.entity.identity).toBe(pump);
    expect(organisational.body.entity.identity).toBe(pump);
    expect(new Set([operational.body.entity.status.label, clinical.body.entity.status.label, organisational.body.entity.status.label]).size).toBe(3);
  });

  it("serves a valid entity that intentionally has no Agora-managed Room", async () => {
    const response = await handleEntityRequest("GET", request(ward, { type: "location", scope: "clinical" }));
    expect(response.status).toBe(200);
    expect(response.body.entity.name).toBe("Ward 4B");
    expect(response.body.entity.attributes.some(({ value }) => value.includes("No Agora-managed Room"))).toBe(true);
    expect(response.body.entity.activities).toBeUndefined();
  });

  it("returns not found for an unknown canonical identity", async () => {
    expect((await handleEntityRequest("GET", request("urn:uuid:70000000-0000-4000-8000-000000000001", {
      type: "device",
      scope: "operational",
    }))).status).toBe(404);
  });

  it("returns conflict when the entity type does not match the canonical identity", async () => {
    expect((await handleEntityRequest("GET", request(triage, { type: "device", scope: "clinical" }))).status).toBe(409);
  });

  it("returns scoped workflow tasks without exposing another entity's tasks", async () => {
    const url = request(pump, { type: "device", scope: "operational" });
    url.pathname = `/api/v1/tasks/${encodeURIComponent(pump)}`;
    const response = await handleTasksRequest("GET", url, "http://localhost:8094");
    expect(response.status).toBe(200);
    expect(response.body.tasks[0].id).toBe("pump-review");
    expect(response.headers["Access-Control-Allow-Origin"]).toBe("http://localhost:8094");
    const unsupported = request(triage, { type: "room", scope: "operational" });
    unsupported.pathname = `/api/v1/tasks/${encodeURIComponent(triage)}`;
    expect((await handleTasksRequest("GET", unsupported)).status).toBe(403);
  });
});