import { describe, expect, it } from "vitest";
import { handleEntityRequest } from "./api.mjs";

const pump = "urn:uuid:50000000-0000-4000-8000-000000000001";
const triage = "urn:uuid:40000000-0000-4000-8000-000000000001";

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
    expect(response.headers["Access-Control-Allow-Origin"]).toBe("null");
    expect(response.headers["Cache-Control"]).toBe("no-store");
  });

  it("rejects missing and malformed context", async () => {
    expect((await handleEntityRequest("GET", request(pump))).status).toBe(400);
    expect((await handleEntityRequest("GET", request("invalid", { type: "device", scope: "operational" }))).status).toBe(400);
  });

  it("returns forbidden for an unsupported information projection", async () => {
    expect((await handleEntityRequest("GET", request(pump, { type: "device", scope: "clinical" }))).status).toBe(403);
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
});