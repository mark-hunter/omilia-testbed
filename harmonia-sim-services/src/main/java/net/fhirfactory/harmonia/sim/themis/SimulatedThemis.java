package net.fhirfactory.harmonia.sim.themis;

import net.fhirfactory.harmonia.sim.information.EntityKey;

public final class SimulatedThemis {
    public static final String PRINCIPAL = "@testuser:omilia.local";
    public static final String AUTHENTICATED_INITIATOR = "@iris-e5-verifier:omilia.local";
    public static final String ROLE = "ClinicalOperator";

    public boolean authorizeModification(String principal, String role, EntityKey entity) {
        return PRINCIPAL.equals(principal) && ROLE.equals(role) && entity != null;
    }

    public boolean authorizePublication(String informationPrincipal, String initiatingUser, String role, EntityKey entity, String intent, String targetRoomId) {
        if (!PRINCIPAL.equals(informationPrincipal) || !AUTHENTICATED_INITIATOR.equals(initiatingUser) ||
                !ROLE.equals(role) || entity == null || targetRoomId == null) return false;
        if ("comment".equals(intent) && "clinical".equals(entity.scope()) && "room".equals(entity.type())) return false;
        return "notify".equals(intent) || "comment".equals(intent);
    }

    public boolean authorizeMessageAction(String principal, String operation, EntityKey entity) {
        return PRINCIPAL.equals(principal) && entity != null && "acknowledge".equals(operation);
    }
}