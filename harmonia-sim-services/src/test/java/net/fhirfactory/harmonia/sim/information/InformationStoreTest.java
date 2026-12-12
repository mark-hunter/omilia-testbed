package net.fhirfactory.harmonia.sim.information;

import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

class InformationStoreTest {
    private static final EntityKey PUMP = new EntityKey("device", "urn:uuid:50000000-0000-4000-8000-000000000001", "operational");
    private static final String OPERATION = "123e4567-e89b-42d3-a456-426614174000";

    @Test
    void persistsAndRetrievesAnOperationWithReplayProtection() {
        InformationStore store = new InformationStore(new SimulatedThemis());

        OperationRecord committed = store.update(PUMP, OPERATION, 1, "Replacement tubing verified");

        assertEquals(2, committed.version());
        assertEquals("Replacement tubing verified", store.get(PUMP).note());
        assertEquals(committed, store.getOperation(OPERATION));
        assertEquals(committed, store.update(PUMP, OPERATION, 1, "Replacement tubing verified"));
        assertThrows(ServiceException.class, () -> store.update(PUMP, OPERATION, 1, "Different content"));
    }

    @Test
    void rejectsInvalidNotesAndStaleVersions() {
        InformationStore store = new InformationStore(new SimulatedThemis());

        assertThrows(ServiceException.class, () -> store.update(PUMP, OPERATION, 1, "  "));
        assertThrows(ServiceException.class, () -> store.update(PUMP, OPERATION, 1, "bad\u0000note"));
        assertThrows(ServiceException.class, () -> store.update(PUMP, OPERATION, 1, "x".repeat(281)));
        store.update(PUMP, OPERATION, 1, "Updated note");
        assertThrows(ServiceException.class, () -> store.update(PUMP, "223e4567-e89b-42d3-a456-426614174000", 1, "Stale write"));
    }

    @Test
    void failedPersistenceDoesNotChangeAuthoritativeState() {
        InformationStore store = new InformationStore(new SimulatedThemis());
        String initial = store.get(PUMP).note();
        store.failNextPersistence();

        ServiceException error = assertThrows(ServiceException.class, () -> store.update(PUMP, OPERATION, 1, "Must not persist"));

        assertEquals(503, error.status());
        assertEquals(initial, store.get(PUMP).note());
        assertEquals(null, store.getOperation(OPERATION));
    }
}