package net.fhirfactory.harmonia.sim.themis;

import net.fhirfactory.harmonia.sim.information.EntityKey;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class SimulatedThemisTest {
    private static final EntityKey PUMP = new EntityKey("device", "urn:uuid:50000000-0000-4000-8000-000000000001", "operational");
    private static final EntityKey TRIAGE = new EntityKey("room", "urn:uuid:40000000-0000-4000-8000-000000000001", "clinical");

    @Test
    void modificationAndPublicationAreSeparateDecisions() {
        SimulatedThemis themis = new SimulatedThemis();

        assertTrue(themis.authorizeModification(SimulatedThemis.PRINCIPAL, SimulatedThemis.ROLE, PUMP));
        assertFalse(themis.authorizeModification("@attacker:omilia.local", SimulatedThemis.ROLE, PUMP));
        assertTrue(themis.authorizePublication(SimulatedThemis.PRINCIPAL, SimulatedThemis.AUTHENTICATED_INITIATOR, SimulatedThemis.ROLE, PUMP, "notify", "!pump:omilia.local"));
        assertFalse(themis.authorizePublication(SimulatedThemis.PRINCIPAL, "@attacker:omilia.local", SimulatedThemis.ROLE, PUMP, "notify", "!pump:omilia.local"));
        assertFalse(themis.authorizePublication(SimulatedThemis.PRINCIPAL, SimulatedThemis.AUTHENTICATED_INITIATOR, SimulatedThemis.ROLE, TRIAGE, "comment", "!triage:omilia.local"));
    }
}