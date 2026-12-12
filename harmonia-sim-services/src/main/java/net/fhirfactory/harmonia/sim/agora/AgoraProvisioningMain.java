package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.nio.file.Files;
import java.nio.file.Path;

public final class AgoraProvisioningMain {
    private AgoraProvisioningMain() {
    }

    public static void main(String[] args) throws Exception {
        String homeserver = System.getenv().getOrDefault("AGORA_MATRIX_HOMESERVER", "http://localhost:8008");
        MatrixCredentials credentials = MatrixCredentials.load();
        Path configPath = Path.of(System.getenv().getOrDefault("AGORA_WIDGET_CONFIG", "dev-env/agora-sim/widget-containers.json"));
        JsonNode config = new ObjectMapper().readTree(Files.readAllBytes(configPath));
        String inviterUser = System.getenv().getOrDefault("MATRIX_TEST_USER", "testuser");
        String inviterPassword = System.getenv().getOrDefault("MATRIX_TEST_PASSWORD", "test-password-local-only");
        String serviceUser = credentials.username();
        MatrixClient inviter = new HttpMatrixClient(homeserver, inviterUser, inviterPassword);
        for (JsonNode room : config.path("managedRooms")) {
            String alias = room.path("roomAlias").asText("");
            if (alias.isBlank()) continue;
            String roomId = inviter.resolveRoomAlias(alias);
            String membership = inviter.roomMembership(roomId, serviceUser);
            if (!"join".equals(membership) && !"invite".equals(membership)) {
                inviter.inviteUser(roomId, serviceUser);
                System.out.println("Agora service identity invited to " + alias);
            }
        }
        inviter.logout();

        MatrixClient agora = new HttpMatrixClient(homeserver, credentials.username(), credentials.password());
        for (JsonNode room : config.path("managedRooms")) {
            String alias = room.path("roomAlias").asText("");
            if (alias.isBlank()) continue;
            agora.joinRoom(alias);
            System.out.println("Agora service identity joined " + alias);
        }
        agora.logout();
    }
}