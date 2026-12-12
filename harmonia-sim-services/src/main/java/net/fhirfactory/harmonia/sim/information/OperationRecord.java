package net.fhirfactory.harmonia.sim.information;

public record OperationRecord(
        String operationId,
        EntityKey entity,
        int version,
        String principal,
        String role,
        String note,
        String committedAt
) {
}