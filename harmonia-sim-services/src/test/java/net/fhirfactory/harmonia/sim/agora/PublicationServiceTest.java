package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import net.fhirfactory.harmonia.sim.information.EntityKey;
import net.fhirfactory.harmonia.sim.information.OperationRecord;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class PublicationServiceTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final EntityKey PUMP = new EntityKey("device", "urn:uuid:50000000-0000-4000-8000-000000000001", "operational");
    private static final EntityKey TRIAGE = new EntityKey("room", "urn:uuid:40000000-0000-4000-8000-000000000001", "clinical");
    private static final String OPERATION = "123e4567-e89b-42d3-a456-426614174000";
    private static final String PUBLICATION = "223e4567-e89b-42d3-a456-426614174000";
    private final FakeMatrix matrix = new FakeMatrix();
    private Path configPath;
    private PublicationCatalogue catalogue;
    private PublicationService service;

    @BeforeEach
    void setUp(@TempDir Path tempDir) throws Exception {
        configPath = tempDir.resolve("widget-containers.json");
        Files.writeString(configPath, """
                {"managedRooms":[
                  {"roomAlias":"#room-infusion-pump:omilia.local","entities":[{"type":"device","instance":"%s"}],"containers":[{"enabled":true,"context":{"entity":{"type":"device","instance":"%s","scope":"operational"}}}]},
                  {"roomAlias":"#room-triage:omilia.local","entities":[{"type":"room","instance":"%s"}],"containers":[{"enabled":true,"context":{"entity":{"type":"room","instance":"%s","scope":"clinical"}}}]}
                ]}
                """.formatted(PUMP.instance(), PUMP.instance(), TRIAGE.instance(), TRIAGE.instance()));
        Path cataloguePath = tempDir.resolve("publication-catalogue.json");
        Files.writeString(cataloguePath, """
                {"entities":[{"instance":"%s","label":"Infusion Pump IP-042"},{"instance":"%s","label":"Triage Room"}],"principals":{"@iris-e5-verifier:omilia.local":"Test Operator"}}
                """.formatted(PUMP.instance(), TRIAGE.instance()));
        catalogue = new PublicationCatalogue(cataloguePath);
        service = createService(Optional.of(operation(PUMP, OPERATION)), tempDir);
    }

    @Test
    void publishesOnlyAfterVerifyingCommitAndUsesTheConfiguredRoom() throws Exception {
        PublicationResult result = service.publish(request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null));

        assertEquals("published", result.status());
        assertEquals("!pump:omilia.local", matrix.sent.getFirst().roomId);
        assertEquals("m.notice", matrix.sent.getFirst().messageType);
        assertEquals("Infusion Pump IP-042\nOperational note updated by Test Operator.", matrix.sent.getFirst().body);
        assertEquals(PUBLICATION, matrix.sent.getFirst().transactionId);
    }

    @Test
    void publishesCommentaryAsDistinctConciseText() throws Exception {
        PublicationResult result = service.publish(request(PUBLICATION, PUMP, "!pump:omilia.local", "comment", "Ready for operational review."));

        assertEquals("published", result.status());
        assertEquals("m.text", matrix.sent.getFirst().messageType);
        assertEquals("Comment by Test Operator: Ready for operational review.", matrix.sent.getFirst().body);
        assertEquals(1, matrix.sent.size());
    }

    @Test
    void acceptsRoomVersionTwelveHashOnlyRoomIdsInThePublicationContract() {
        String roomId = "!" + "a".repeat(43);
        PublicationRequest parsed = PublicationRequest.parse(request(PUBLICATION, PUMP, roomId, "notify", null));

        assertEquals(roomId, parsed.targetRoomId());
    }

    @Test
    void rejectsRoomMismatchUnmanagedEntityAndUncommittedOperation() throws Exception {
        assertEquals(403, assertThrows(PublicationException.class, () -> service.publish(request(PUBLICATION, PUMP, "!triage:omilia.local", "notify", null))).status());
        EntityKey unmanaged = new EntityKey("device", "urn:uuid:60000000-0000-4000-8000-000000000001", "operational");
        assertEquals(403, assertThrows(PublicationException.class, () -> service.publish(request(PUBLICATION, unmanaged, "!pump:omilia.local", "notify", null))).status());
        service = createService(Optional.empty(), configPath.getParent());
        assertEquals(409, assertThrows(PublicationException.class, () -> service.publish(request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null))).status());
        assertEquals(0, matrix.sent.size());
    }

    @Test
    void rejectsIdentityMismatchEncryptedRoomAndDeniedThemisDecision() throws Exception {
        JsonNode forged = request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null);
        ((com.fasterxml.jackson.databind.node.ObjectNode) forged).put("initiatingUserId", "@attacker:omilia.local");
        assertEquals(403, assertThrows(PublicationException.class, () -> service.publish(forged)).status());

        matrix.encryptedRoom = "!pump:omilia.local";
        assertEquals(409, assertThrows(PublicationException.class, () -> service.publish(request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null))).status());
        matrix.encryptedRoom = null;

        service = createService(Optional.of(operation(TRIAGE, OPERATION)), configPath.getParent());
        assertEquals(403, assertThrows(PublicationException.class, () -> service.publish(request(PUBLICATION, TRIAGE, "!triage:omilia.local", "comment", "Share this"))).status());
        assertEquals(0, matrix.sent.size());
    }

    @Test
    void retriesFailuresAndProtectsAgainstDuplicateOrConflictingPublicationIds() throws Exception {
        service.failNextMatrixPublication();
        assertEquals(503, assertThrows(PublicationException.class, () -> service.publish(request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null))).status());
        assertEquals("published", service.publish(request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null)).status());
        assertEquals("published", service.publish(request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null)).status());
        assertEquals(1, matrix.sent.size());

        JsonNode conflict = request(PUBLICATION, PUMP, "!pump:omilia.local", "comment", "Changed payload");
        assertEquals(409, assertThrows(PublicationException.class, () -> service.publish(conflict)).status());
        assertEquals(409, assertThrows(PublicationException.class, () -> service.publish(request("323e4567-e89b-42d3-a456-426614174000", PUMP, "!pump:omilia.local", "notify", null))).status());
    }

    @Test
    void retriesTheSameTransactionAfterThePublicationResponseIsLost() throws Exception {
        service.loseNextResponseAfterSend();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/api/v1/", new AgoraServerMain.Handler(service, true));
        server.start();
        try {
            URI endpoint = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/api/v1/publications");
            HttpClient http = HttpClient.newHttpClient();
            HttpResponse<String> lost = post(http, endpoint, request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null));
            HttpResponse<String> retry = post(http, endpoint, request(PUBLICATION, PUMP, "!pump:omilia.local", "notify", null));
            assertEquals(503, lost.statusCode());
            assertEquals(200, retry.statusCode());
            assertEquals(1, matrix.sent.size());
        } finally {
            server.stop(0);
        }
    }

    private PublicationService createService(Optional<OperationRecord> committed, Path tempDir) throws Exception {
        return new PublicationService(
                operationId -> committed,
                new ConfiguredDestinationResolver(configPath, matrix),
                matrix,
                catalogue,
                new SimulatedThemis()
        );
    }

    private static OperationRecord operation(EntityKey entity, String operationId) {
        return new OperationRecord(operationId, entity, 2, SimulatedThemis.PRINCIPAL, SimulatedThemis.ROLE, "Committed note", "2026-01-01T00:00:00Z");
    }

    private static JsonNode request(String publicationId, EntityKey entity, String roomId, String intent, String comment) {
        var json = JSON.createObjectNode();
        json.put("contract", "harmonia.collaboration-publication");
        json.put("version", "1");
        json.put("publicationId", publicationId);
        json.put("operationId", OPERATION);
        json.put("operationVersion", 2);
        var entityJson = json.putObject("entity");
        entityJson.put("type", entity.type());
        entityJson.put("instance", entity.instance());
        entityJson.put("scope", entity.scope());
        json.put("targetRoomId", roomId);
        json.put("intent", intent);
        if (comment != null) json.put("comment", comment);
        json.put("initiatingUserId", SimulatedThemis.AUTHENTICATED_INITIATOR);
        return json;
    }

    private static HttpResponse<String> post(HttpClient client, URI uri, JsonNode body) throws Exception {
        return client.send(HttpRequest.newBuilder(uri)
                        .header("Origin", "http://localhost:8080")
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)))
                        .build(), HttpResponse.BodyHandlers.ofString());
    }

    private static final class FakeMatrix implements MatrixClient {
        private final List<SentMessage> sent = new ArrayList<>();
        private String encryptedRoom;

        @Override
        public String resolveRoomAlias(String roomAlias) {
            return roomAlias.contains("triage") ? "!triage:omilia.local" : "!pump:omilia.local";
        }

        @Override
        public boolean isEncrypted(String roomId) {
            return roomId.equals(encryptedRoom);
        }

        @Override
        public String sendMessage(String roomId, String transactionId, String messageType, String body) {
            sent.add(new SentMessage(roomId, transactionId, messageType, body));
            return "$" + transactionId;
        }
    }

    private record SentMessage(String roomId, String transactionId, String messageType, String body) {
    }
}