package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class HarmoniaCommandServiceTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ROOM_ID = "!engineering:omilia.local";
    private static final String ENGINEERING = "@testuser:omilia.local";
    private static final String RESTRICTED = "@restricted:omilia.local";
    private static final String COMMAND = "/harmonia entity --type=Node --action=List";

    @Test
    void servesVocabularyOnlyForTheConfiguredRoleAndReReadsRoleFixture(@TempDir Path tempDir) throws Exception {
        FakeMatrix matrix = new FakeMatrix();
        Path roles = roles(tempDir, "Engineering");
        HarmoniaCommandService service = service(tempDir, matrix, roles);

        JsonNode available = service.vocabulary(vocabularyRequest(), "engineering-token");
        assertEquals("#engineering:omilia.local", available.path("roomAlias").asText());
        assertEquals("entity", available.path("resources").get(0).asText());
        assertEquals("Node", available.path("commands").path("entity").path("parameters").get(0).path("values").get(0).asText());

        JsonNode restricted = service.vocabulary(vocabularyRequest(), "restricted-token");
        assertTrue(restricted.path("resources").isEmpty());

        Files.writeString(roles, roleFixture("Restricted"));
        JsonNode changed = service.vocabulary(vocabularyRequest(), "engineering-token");
        assertTrue(changed.path("resources").isEmpty());
    }

    @Test
    void executesOnlyTheSupportedNodeListWithEitherParameterOrderAndPublishesNoMatrixEvents(@TempDir Path tempDir) throws Exception {
        FakeMatrix matrix = new FakeMatrix();
        HarmoniaCommandService service = service(tempDir, matrix, roles(tempDir, "Engineering"));

        for (String command : List.of(COMMAND, "/harmonia entity --action=List --type=Node")) {
            JsonNode result = service.execute(executeRequest(command), "engineering-token");
            assertEquals("success", result.path("status").asText());
            assertEquals("#engineering:omilia.local", result.path("roomAlias").asText());
            assertEquals(3, result.path("nodes").size());
            assertEquals("node-003", result.path("nodes").get(2).path("id").asText());
            assertEquals("DEGRADED", result.path("nodes").get(2).path("status").asText());
        }
        assertTrue(matrix.sent.isEmpty());
    }

    @Test
    void rejectsManualCommandEntryForRestrictedRoleEvenWhenVocabularyWasBypassed(@TempDir Path tempDir) throws Exception {
        HarmoniaCommandService service = service(tempDir, new FakeMatrix(), roles(tempDir, "Engineering"));

        HarmoniaCommandException error = assertThrows(HarmoniaCommandException.class,
                () -> service.execute(executeRequest(COMMAND), "restricted-token"));

        assertEquals(403, error.status());
        assertEquals("command_not_authorized", error.code());
        assertEquals("authorisation", error.category());
    }

    @Test
    void distinguishesInvalidCommandsParametersIdentityAndRoomContext(@TempDir Path tempDir) throws Exception {
        FakeMatrix matrix = new FakeMatrix();
        HarmoniaCommandService service = service(tempDir, matrix, roles(tempDir, "Engineering"));

        assertError(service, executeRequest("/harmonia referrals"), "command_invalid", 400);
        assertError(service, executeRequest("/harmonia entity --type=Device --action=List"), "parameter_invalid", 400);
        assertError(service, executeRequest("/harmonia entity --type=Node --type=Node --action=List"), "parameter_invalid", 400);
        assertError(service, executeRequest(COMMAND), "invalid_identity", 401, "bad-token");

        matrix.unmanaged = true;
        assertError(service, executeRequest(COMMAND), "room_not_managed", 404);
        matrix.unmanaged = false;
        matrix.membership = "leave";
        assertError(service, executeRequest(COMMAND), "room_membership_required", 403);
    }

    @Test
    void distinguishesAnExecutionFailureFromValidationAndAuthorisation(@TempDir Path tempDir) throws Exception {
        HarmoniaCommandService service = service(tempDir, new FakeMatrix(), roles(tempDir, "Engineering"));
        service.failNextExecution();

        HarmoniaCommandException error = assertThrows(HarmoniaCommandException.class,
                () -> service.execute(executeRequest(COMMAND), "engineering-token"));

        assertEquals(503, error.status());
        assertEquals("command_execution_failed", error.code());
        assertEquals("execution", error.category());
        assertFalse(service.vocabulary(vocabularyRequest(), "engineering-token").path("resources").isEmpty());
    }

    private static void assertError(HarmoniaCommandService service, JsonNode request, String code, int status) {
        assertError(service, request, code, status, "engineering-token");
    }

    private static void assertError(HarmoniaCommandService service, JsonNode request, String code, int status, String token) {
        HarmoniaCommandException error = assertThrows(HarmoniaCommandException.class, () -> service.execute(request, token));
        assertEquals(status, error.status());
        assertEquals(code, error.code());
    }

    private static HarmoniaCommandService service(Path tempDir, FakeMatrix matrix, Path roles) throws Exception {
        Path rooms = tempDir.resolve("rooms.json");
        Files.writeString(rooms, "{\"managedRooms\":[{\"roomAlias\":\"#engineering:omilia.local\"}]}");
        return new HarmoniaCommandService(rooms, matrix, token -> switch (token) {
            case "engineering-token" -> ENGINEERING;
            case "restricted-token" -> RESTRICTED;
            default -> throw new MessageActionException(401, "invalid_openid_token", "Invalid test token");
        }, new SimulatedThemis(roles));
    }

    private static Path roles(Path tempDir, String engineeringRole) throws Exception {
        Path roles = tempDir.resolve("roles.json");
        Files.writeString(roles, roleFixture(engineeringRole));
        return roles;
    }

    private static String roleFixture(String engineeringRole) {
        return "{\"roles\":{\"" + ENGINEERING + "\":\"" + engineeringRole + "\",\"" + RESTRICTED + "\":\"Restricted\"}," +
                "\"permissions\":{\"Engineering\":[\"entity:List:Node\"],\"Restricted\":[]}}";
    }

    private static JsonNode vocabularyRequest() throws Exception {
        return JSON.readTree("{\"roomId\":\"" + ROOM_ID + "\"}");
    }

    private static JsonNode executeRequest(String command) throws Exception {
        return JSON.createObjectNode().put("roomId", ROOM_ID).put("command", command);
    }

    private static final class FakeMatrix implements MatrixClient {
        private final List<String> sent = new ArrayList<>();
        private String membership = "join";
        private boolean unmanaged;

        @Override
        public String resolveRoomAlias(String roomAlias) {
            if (unmanaged) return "!another:omilia.local";
            return "#engineering:omilia.local".equals(roomAlias) ? ROOM_ID : "!another:omilia.local";
        }

        @Override
        public boolean isEncrypted(String roomId) {
            return false;
        }

        @Override
        public String sendMessage(String roomId, String transactionId, String messageType, String body) {
            sent.add(body);
            return "$sent";
        }

        @Override
        public String roomMembership(String roomId, String userId) {
            return membership;
        }
    }
}