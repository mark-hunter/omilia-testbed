package net.fhirfactory.harmonia.sim.agora;

import net.fhirfactory.harmonia.sim.information.OperationRecord;

import java.util.Optional;

@FunctionalInterface
public interface InformationOperationLookup {
    Optional<OperationRecord> find(String operationId) throws Exception;
}