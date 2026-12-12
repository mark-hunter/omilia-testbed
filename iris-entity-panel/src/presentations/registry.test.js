import { describe, expect, it } from "vitest";
import { parsePresentationRequest, PRESENTATIONS, resolvePresentation } from "./registry.js";

const pump = { type: "device", scope: "operational" };
const triage = { type: "room", scope: "clinical" };

describe("named presentation registry", () => {
  it("parses missing, valid, duplicate, and malformed requests", () => {
    expect(parsePresentationRequest("").status).toBe("missing");
    expect(parsePresentationRequest("?presentation_view=OperationalComponentRoomView")).toMatchObject({
      status: "valid",
      id: "OperationalComponentRoomView",
    });
    expect(parsePresentationRequest("?presentation_view=A&presentation_view=B").status).toBe("invalid");
    expect(parsePresentationRequest("?presentation_view=../RemoteComponent").status).toBe("invalid");
  });

  it("resolves distinct Room-View tab compositions for pump and triage contexts", () => {
    const operational = resolvePresentation("OperationalComponentRoomView", { embedded: true, entity: pump });
    const clinical = resolvePresentation("ClinicalActivityRoomView", { embedded: true, entity: triage });

    expect(operational.status).toBe("valid");
    expect(clinical.status).toBe("valid");
    expect(operational.presentation.tabs.map(({ id }) => id)).toEqual(["status", "activities", "device-log", "workflow", "edit"]);
    expect(clinical.presentation.tabs.map(({ id }) => id)).toEqual(["activities", "workflow", "overview", "edit"]);
    expect(Object.isFrozen(PRESENTATIONS.OperationalComponentRoomView.tabs)).toBe(true);
  });

  it("fails closed for unknown identifiers, kind mismatch, and unsupported entity contexts", () => {
    expect(resolvePresentation("MissingRoomView", { embedded: true, entity: pump }).status).toBe("invalid");
    expect(resolvePresentation("IrisDefaultView", { embedded: true, entity: pump }).status).toBe("invalid");
    expect(resolvePresentation("OperationalComponentRoomView", { embedded: false, entity: pump }).status).toBe("invalid");
    expect(resolvePresentation("OperationalComponentRoomView", { embedded: true, entity: triage }).status).toBe("invalid");
    expect(resolvePresentation("ClinicalActivityRoomView", { embedded: true, entity: { type: "room", scope: "operational" } }).status).toBe("invalid");
    expect(resolvePresentation("IrisDefaultView", { embedded: false }).status).toBe("valid");
  });
});