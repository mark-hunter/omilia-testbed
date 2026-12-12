package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.file.Path;
import java.util.Set;

public final class AgoraServerMain {
    private AgoraServerMain() {
    }

    public static void main(String[] args) throws Exception {
        int port = Integer.parseInt(System.getenv().getOrDefault("E62_AGORA_PORT", "8095"));
        String informationUrl = System.getenv().getOrDefault("E62_INFORMATION_URL", "http://127.0.0.1:8096");
        String homeserver = System.getenv().getOrDefault("AGORA_MATRIX_HOMESERVER", "http://localhost:8008");
        MatrixCredentials credentials = MatrixCredentials.load();
        Path config = Path.of(System.getenv().getOrDefault("AGORA_WIDGET_CONFIG", "dev-env/agora-sim/widget-containers.json"));
        Path cataloguePath = Path.of(System.getenv().getOrDefault("AGORA_PUBLICATION_CATALOGUE", "dev-env/agora-sim/publication-catalogue.json"));
        boolean testFaults = Boolean.parseBoolean(System.getenv().getOrDefault("E62_TEST_FAULTS", "false"));
        MatrixClient matrix = new HttpMatrixClient(homeserver, credentials.username(), credentials.password());
        var service = new PublicationService(
                new HttpInformationOperationLookup(informationUrl),
                new ConfiguredDestinationResolver(config, matrix),
                matrix,
                new PublicationCatalogue(cataloguePath),
                new SimulatedThemis()
        );
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/api/v1/", new Handler(service, testFaults));
        server.start();
        System.out.println("E6.2 Agora publication service listening at http://127.0.0.1:" + port);
    }

    static final class Handler implements com.sun.net.httpserver.HttpHandler {
        private static final ObjectMapper JSON = new ObjectMapper();
        private static final Set<String> BROWSER_ORIGINS = Set.of("http://localhost:8080", "http://127.0.0.1:8080");
        private final PublicationService service;
        private final boolean testFaults;

        Handler(PublicationService service, boolean testFaults) {
            this.service = service;
            this.testFaults = testFaults;
        }

        @Override
        public void handle(HttpExchange exchange) throws IOException {
            String origin = exchange.getRequestHeaders().getFirst("Origin");
            var headers = exchange.getResponseHeaders();
            headers.set("Cache-Control", "no-store");
            headers.set("X-Content-Type-Options", "nosniff");
            if (origin != null && BROWSER_ORIGINS.contains(origin)) {
                headers.set("Access-Control-Allow-Origin", origin);
                headers.set("Vary", "Origin");
                headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
                headers.set("Access-Control-Allow-Headers", "Content-Type");
            }
            try {
                if ("OPTIONS".equals(exchange.getRequestMethod())) {
                    respond(exchange, origin != null && BROWSER_ORIGINS.contains(origin) ? 204 : 403, null);
                    return;
                }
                String path = exchange.getRequestURI().getPath();
                if ("/api/v1/test/faults".equals(path) && "POST".equals(exchange.getRequestMethod()) &&
                        testFaults && origin == null && exchange.getRemoteAddress().getAddress().isLoopbackAddress()) {
                    JsonNode body = readJson(exchange);
                    if (!body.isObject() || body.size() != 1 || !body.path("mode").isTextual()) {
                        respond(exchange, 400, errorJson("invalid_fault", "A single test fault mode is required"));
                        return;
                    }
                    switch (body.path("mode").asText()) {
                        case "fail-next-publication" -> service.failNextMatrixPublication();
                        case "response-lost-after-send" -> service.loseNextResponseAfterSend();
                        default -> {
                            respond(exchange, 400, errorJson("invalid_fault", "Unknown test fault mode"));
                            return;
                        }
                    }
                    respond(exchange, 200, errorJson("fault_armed", "Test fault armed"));
                    return;
                }
                if (!"POST".equals(exchange.getRequestMethod())) {
                    respond(exchange, 405, errorJson("method_not_allowed", "Only POST is supported"));
                    return;
                }
                if (origin == null || !BROWSER_ORIGINS.contains(origin)) {
                    respond(exchange, 403, errorJson("origin_not_allowed", "A permitted Omilia origin is required"));
                    return;
                }
                if ("/api/v1/publications".equals(path)) {
                    JsonNode body = readJson(exchange);
                    PublicationResult result = service.publish(body);
                    if ("published".equals(result.status()) && service.consumeResponseLossAfterSend()) {
                        respond(exchange, 503, errorJson("publication_outcome_unknown", "The response was lost after send; retry using the same publication ID"));
                    } else {
                        respond(exchange, 200, service.resultJson(result));
                    }
                    return;
                }
                respond(exchange, 404, errorJson("not_found", "Not found"));
            } catch (PublicationException error) {
                respond(exchange, error.status(), errorJson(error.code(), error.getMessage()));
            } catch (Exception error) {
                respond(exchange, 500, errorJson("internal_error", "Agora could not process the publication request"));
            } finally {
                exchange.close();
            }
        }

        private static JsonNode readJson(HttpExchange exchange) throws IOException {
            byte[] body = exchange.getRequestBody().readNBytes(16_385);
            if (body.length > 16_384) throw new PublicationException(413, "request_too_large", "Publication request is too large");
            JsonNode json;
            try {
                json = JSON.readTree(body);
            } catch (JsonProcessingException error) {
                throw new PublicationException(400, "invalid_request", "Publication request is not valid JSON");
            }
            if (json == null || !json.isObject()) throw new PublicationException(400, "invalid_request", "A JSON object is required");
            return json;
        }

        private static ObjectNode errorJson(String code, String message) {
            ObjectNode json = JSON.createObjectNode();
            json.put("code", code);
            json.put("message", message);
            return json;
        }

        private static void respond(HttpExchange exchange, int status, JsonNode body) throws IOException {
            if (status == 204) {
                exchange.sendResponseHeaders(status, -1);
                return;
            }
            byte[] bytes = JSON.writeValueAsBytes(body == null ? JSON.nullNode() : body);
            exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
            exchange.sendResponseHeaders(status, bytes.length);
            exchange.getResponseBody().write(bytes);
        }
    }
}