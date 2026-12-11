import { describe, expect, it } from "vitest";
import { parseEntityContext } from "./context.js";

const pump = "urn:uuid:50000000-0000-4000-8000-000000000001";

function query(overrides = {}) {
  const values = {
    context_version: "1",
    entity_type: "device",
    entity_instance: pump,
    entity_scope: "operational",
    room_id: "!pump:omilia.local",
    room_alias: "#room-infusion-pump:omilia.local",
    ...overrides,
  };
  return new URLSearchParams(values).toString();
}

describe("entity context initialisation", () => {
  it("parses a validated entity and Room context", () => {
    const parsed = parseEntityContext(query({ theme: "dark" }), true);
    expect(parsed.status).toBe("valid");
    expect(parsed.context).toMatchObject({
      entity: { type: "device", instance: pump, scope: "operational" },
      room: { identity: "!pump:omilia.local", alias: "#room-infusion-pump:omilia.local" },
      theme: "dark",
    });
  });

  it("accepts hash-based Room IDs without a server name", () => {
    const parsed = parseEntityContext(query({ room_id: "!LeZWUElHkB6oon2msnS93ehaaie91gVMRXmMrIv1uD0" }), true);
    expect(parsed.status).toBe("valid");
    expect(parsed.context.room.identity).toBe("!LeZWUElHkB6oon2msnS93ehaaie91gVMRXmMrIv1uD0");
    expect(parseEntityContext(query({ room_id: "!short" }), true).status).toBe("invalid");
  });

  it("returns missing for an empty standalone URL", () => {
    expect(parseEntityContext("", false).status).toBe("missing");
  });

  it("accepts a valid standalone entity context without a Matrix Room", () => {
    const parsed = parseEntityContext(query({ room_id: "", room_alias: "" }), false);
    expect(parsed.status).toBe("valid");
    expect(parsed.context.room).toEqual({ identity: "", alias: null });
  });

  it("continues to require a Room for embedded entity context", () => {
    expect(parseEntityContext(query({ room_id: "", room_alias: "" }), true).status).toBe("invalid");
  });

  it("rejects malformed or unsupported context instead of partially accepting it", () => {
    expect(parseEntityContext(query({ entity_instance: "untrusted" }), false).status).toBe("invalid");
    expect(parseEntityContext(query({ context_version: "2" }), false).status).toBe("invalid");
    expect(parseEntityContext(query({ entity_scope: "admin" }), false).status).toBe("invalid");
  });

  it("requires Room identity when embedded", () => {
    expect(parseEntityContext(query({ room_id: "", room_alias: "" }), true)).toMatchObject({
      status: "invalid",
      context: null,
    });
  });
});