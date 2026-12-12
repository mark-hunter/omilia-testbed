package net.fhirfactory.harmonia.sim.information;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class InformationServiceHttpTest {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String INSTANCE = "urn:uuid:50000000-0000-4000-8000-000000000001";

    @Test
    void servesVersionedNotesToTheSandboxedIrisOriginAndProtectsInternalLookup() throws Exception {
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        InformationStore store = new InformationStore(new SimulatedThemis());
        server.createContext("/api/v1/", new InformationServiceMain.Handler(store, true));
        server.start();
        try {
            URI noteUri = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/api/v1/notes/" +
                    java.net.URLEncoder.encode(INSTANCE, java.nio.charset.StandardCharsets.UTF_8) + "?type=device&scope=operational");
            HttpClient http = HttpClient.newHttpClient();
            HttpResponse<String> initial = http.send(HttpRequest.newBuilder(noteUri).header("Origin", "null").GET().build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, initial.statusCode());
            assertEquals("null", initial.headers().firstValue("Access-Control-Allow-Origin").orElseThrow());
            assertEquals(1, JSON.readTree(initial.body()).path("version").asInt());

            var update = JSON.createObjectNode();
            update.put("operationId", "123e4567-e89b-42d3-a456-426614174000");
            update.put("expectedVersion", 1);
            update.put("note", "Persisted through the service API");
            HttpResponse<String> saved = http.send(HttpRequest.newBuilder(noteUri)
                    .header("Origin", "null")
                    .header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(update)))
                    .build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, saved.statusCode());
            assertEquals(2, JSON.readTree(saved.body()).path("version").asInt());

            HttpResponse<String> refreshed = http.send(HttpRequest.newBuilder(noteUri).header("Origin", "http://localhost:8093").GET().build(), HttpResponse.BodyHandlers.ofString());
            JsonNode savedNote = JSON.readTree(refreshed.body());
            assertEquals("Persisted through the service API", savedNote.path("note").asText());
            assertEquals(2, savedNote.path("version").asInt());

            HttpResponse<String> operation = http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + server.getAddress().getPort() +
                    "/api/v1/operations/123e4567-e89b-42d3-a456-426614174000")).GET().build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(200, operation.statusCode());
            assertEquals(SimulatedThemis.PRINCIPAL, JSON.readTree(operation.body()).path("principal").asText());

            HttpResponse<String> rejected = http.send(HttpRequest.newBuilder(noteUri)
                    .header("Origin", "https://untrusted.example")
                    .header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(update)))
                    .build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(403, rejected.statusCode());
            assertTrue(JSON.readTree(rejected.body()).path("error").asText().contains("origin"));

            URI unexpectedQuery = URI.create(noteUri + "&untrusted=1");
            HttpResponse<String> invalidQuery = http.send(HttpRequest.newBuilder(unexpectedQuery).header("Origin", "null").GET().build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, invalidQuery.statusCode());

            HttpResponse<String> malformedJson = http.send(HttpRequest.newBuilder(noteUri)
                    .header("Origin", "null")
                    .header("Content-Type", "application/json")
                    .PUT(HttpRequest.BodyPublishers.ofString("{not-json"))
                    .build(), HttpResponse.BodyHandlers.ofString());
            assertEquals(400, malformedJson.statusCode());
        } finally {
            server.stop(0);
        }
    }
}