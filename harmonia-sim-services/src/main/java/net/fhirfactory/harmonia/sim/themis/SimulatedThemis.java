package net.fhirfactory.harmonia.sim.themis;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import net.fhirfactory.harmonia.sim.information.EntityKey;

import java.nio.file.Files;
import java.nio.file.Path;

public final class SimulatedThemis {
    private static final ObjectMapper JSON = new ObjectMapper();
    public static final String PRINCIPAL = "@testuser:omilia.local";
    public static final String AUTHENTICATED_INITIATOR = "@iris-e5-verifier:omilia.local";
    public static final String ROLE = "ClinicalOperator";
    private final Path harmoniaRolesPath;

    public SimulatedThemis() {
        this(Path.of(System.getenv().getOrDefault("E7_THEMIS_ROLES", "dev-env/agora-sim/themis-roles.json")));
    }

    public SimulatedThemis(Path harmoniaRolesPath) {
        this.harmoniaRolesPath = harmoniaRolesPath;
    }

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

    public boolean authorizeHarmoniaCommand(String principal, String resource, String type, String action) {
        String permission = resource + ":" + action + ":" + type;
        try {
            JsonNode fixture = JSON.readTree(Files.readAllBytes(harmoniaRolesPath));
            String role = fixture.path("roles").path(principal).asText("");
            JsonNode permissions = fixture.path("permissions").path(role);
            if (!permissions.isArray()) return false;
            for (JsonNode candidate : permissions) {
                if (permission.equals(candidate.asText())) return true;
            }
        } catch (Exception ignored) {
            return false;
        }
        return false;
    }
}