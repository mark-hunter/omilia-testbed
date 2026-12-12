package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import net.fhirfactory.harmonia.sim.information.EntityKey;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MessageActionServiceTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final EntityKey PUMP = new EntityKey("device", "urn:uuid:50000000-0000-4000-8000-000000000001", "operational");
    private static final String ROOM_ID = "!pump:omilia.local";
    private static final Instant NOW = Instant.parse("2026-12-12T12:00:00Z");

    @Test
    void permitsAcknowledgementOnlyOnClickAndPersistsTheOutcome(@TempDir Path tempDir) throws Exception {
        try (TokenServer tokens = new TokenServer()) {
            FakeMatrix matrix = new FakeMatrix();
            Path registry = tempDir.resolve("actions.json");
            MessageActionService service = service(matrix, tokens, registry);
            service.createDemoMessages(ROOM_ID, PUMP, "Infusion Pump");
            JsonNode action = action(matrix.sent.getFirst(), 1);

            MessageActionService.ActionResult result = service.execute(request(action, matrix.sent.getFirst().eventId), "valid token");

            assertEquals("completed", result.status());
            assertTrue(result.message().contains("Acknowledged"));
            SentEvent reply = matrix.sent.getLast();
            assertEquals("m.notice", reply.content.path("msgtype").asText());
            assertEquals(matrix.sent.getFirst().eventId, reply.content.path("m.relates_to").path("m.in_reply_to").path("event_id").asText());
            assertThrows(MessageActionException.class, () -> service.execute(request(action, matrix.sent.getFirst().eventId), "valid token"));
            assertTrue(Files.readString(registry).contains("\"completed\":true"));
            assertEquals(409, assertThrows(MessageActionException.class,
                    () -> service(matrix, tokens, registry).execute(request(action, matrix.sent.getFirst().eventId), "valid token")).status());
        }
    }

    @Test
    void deniesThemisPolicyWithoutCompletingOrPostingAnOutcome(@TempDir Path tempDir) throws Exception {
        try (TokenServer tokens = new TokenServer()) {
            FakeMatrix matrix = new FakeMatrix();
            MessageActionService service = service(matrix, tokens, tempDir.resolve("actions.json"));
            service.createDemoMessages(ROOM_ID, PUMP, "Infusion Pump");
            JsonNode denied = action(matrix.sent.getFirst(), 2);

            MessageActionException error = assertThrows(MessageActionException.class,
                    () -> service.execute(request(denied, matrix.sent.getFirst().eventId), "valid token"));

            assertEquals(403, error.status());
            assertEquals(2, matrix.sent.size());
        }
    }

    @Test
    void createsV2IconMessagesAndRegistersTheirExecuteActions(@TempDir Path tempDir) throws Exception {
        try (TokenServer tokens = new TokenServer()) {
            FakeMatrix matrix = new FakeMatrix();
            MessageActionService service = service(matrix, tokens, tempDir.resolve("actions.json"));
            List<String> eventIds = service.createIconDemoMessages(ROOM_ID, PUMP, "Infusion Pump");

            assertEquals(2, eventIds.size());
            JsonNode iconMessage = matrix.sent.getFirst().content;
            JsonNode descriptor = iconMessage.path(RichMessageCatalogue.ACTIONS_KEY);
            assertEquals(2, descriptor.path("version").asInt());
            assertEquals("pop-out", action(matrix.sent.getFirst(), 0).path("icon").asText());
            assertEquals("check", action(matrix.sent.getFirst(), 1).path("icon").asText());
            assertEquals("warning", action(matrix.sent.getFirst(), 2).path("icon").asText());

            JsonNode newspaper = action(matrix.sent.get(1), 0);
            assertEquals("link", newspaper.path("kind").asText());
            assertEquals("newspaper", newspaper.path("icon").asText());
            assertEquals("https://smh.com.au", newspaper.path("url").asText());
            assertEquals("<svg onload=alert(1)>", action(matrix.sent.get(1), 1).path("icon").asText());
            assertEquals("https://smh.com.au/icon.svg", action(matrix.sent.get(1), 2).path("icon").asText());

            MessageActionService.ActionResult result = service.execute(request(action(matrix.sent.getFirst(), 1), eventIds.getFirst()), "valid token");
            assertEquals("completed", result.status());
            assertEquals(403, assertThrows(MessageActionException.class,
                    () -> service.execute(request(action(matrix.sent.getFirst(), 2), eventIds.getFirst()), "valid token")).status());
        }
    }

    @Test
    void rejectsExpiredUnavailableBadTokenRoomMismatchAndNonMemberActions(@TempDir Path tempDir) throws Exception {
        try (TokenServer tokens = new TokenServer()) {
            FakeMatrix matrix = new FakeMatrix();
            Path registry = tempDir.resolve("actions.json");
            MessageActionService service = service(matrix, tokens, registry);
            service.createDemoMessages(ROOM_ID, PUMP, "Infusion Pump");
            JsonNode valid = action(matrix.sent.getFirst(), 1);
            JsonNode expired = action(matrix.sent.get(1), 0);

            assertEquals(410, assertThrows(MessageActionException.class,
                    () -> service.execute(request(expired, matrix.sent.get(1).eventId), "valid token")).status());
            assertEquals(404, assertThrows(MessageActionException.class,
                    () -> service.execute(request(UUID.randomUUID().toString(), ROOM_ID, matrix.sent.getFirst().eventId), "valid token")).status());
            assertEquals(401, assertThrows(MessageActionException.class,
                    () -> service.execute(request(valid, matrix.sent.getFirst().eventId), "invalid")).status());
            assertEquals(409, assertThrows(MessageActionException.class,
                    () -> service.execute(request(valid, "$different-event"), "valid token")).status());

            matrix.membership = "leave";
            assertEquals(403, assertThrows(MessageActionException.class,
                    () -> service.execute(request(valid, matrix.sent.getFirst().eventId), "valid token")).status());
            assertFalse(Files.readString(registry).contains("\"completed\":true"));
            assertEquals(2, matrix.sent.size());
        }
    }

    @Test
    void openIdVerifierUsesHomeserverIdentityAndRejectsInvalidTokens() throws Exception {
        try (TokenServer tokens = new TokenServer()) {
            OpenIdVerifier verifier = new OpenIdVerifier(tokens.url());

            assertEquals(SimulatedThemis.PRINCIPAL, verifier.verify("valid token"));
            assertEquals(401, assertThrows(MessageActionException.class, () -> verifier.verify("invalid")).status());
        }
    }

    private static MessageActionService service(FakeMatrix matrix, TokenServer tokens, Path registry) throws Exception {
        return new MessageActionService(matrix, new OpenIdVerifier(tokens.url()), new SimulatedThemis(), registry,
                Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private static JsonNode action(SentEvent event, int index) {
        return event.content.path(RichMessageCatalogue.ACTIONS_KEY).path("actions").get(index);
    }

    private static JsonNode request(JsonNode action, String eventId) {
        return request(action.path("id").asText(), ROOM_ID, eventId);
    }

    private static JsonNode request(String actionId, String roomId, String eventId) {
        var request = JSON.createObjectNode();
        request.put("actionId", actionId);
        request.put("roomId", roomId);
        request.put("eventId", eventId);
        return request;
    }

    private static final class FakeMatrix implements MatrixClient {
        private final List<SentEvent> sent = new ArrayList<>();
        private String membership = "join";

        @Override
        public String resolveRoomAlias(String roomAlias) {
            return ROOM_ID;
        }

        @Override
        public boolean isEncrypted(String roomId) {
            return false;
        }

        @Override
        public String sendMessage(String roomId, String transactionId, String messageType, String body) {
            return "$fallback";
        }

        @Override
        public String sendEvent(String roomId, String transactionId, JsonNode content) {
            String eventId = "$e63-event-" + (sent.size() + 1);
            sent.add(new SentEvent(roomId, eventId, content.deepCopy()));
            return eventId;
        }

        @Override
        public String roomMembership(String roomId, String userId) {
            return membership;
        }
    }

    private record SentEvent(String roomId, String eventId, JsonNode content) {
    }

    private static final class TokenServer implements AutoCloseable {
        private final HttpServer server;

        private TokenServer() throws Exception {
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/_matrix/federation/v1/openid/userinfo", exchange -> {
                String query = exchange.getRequestURI().getRawQuery();
                String token = query == null ? "" : URLDecoder.decode(query.substring(query.indexOf('=') + 1), StandardCharsets.UTF_8);
                int status = "valid token".equals(token) ? 200 : 401;
                byte[] body = status == 200 ? ("{\"sub\":\"" + SimulatedThemis.PRINCIPAL + "\"}").getBytes(StandardCharsets.UTF_8) : new byte[0];
                exchange.sendResponseHeaders(status, body.length);
                if (body.length > 0) exchange.getResponseBody().write(body);
                exchange.close();
            });
            server.start();
        }

        private String url() {
            return "http://127.0.0.1:" + server.getAddress().getPort();
        }

        @Override
        public void close() {
            server.stop(0);
        }
    }
}