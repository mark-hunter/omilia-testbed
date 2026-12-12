package net.fhirfactory.harmonia.sim.information;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.Set;

public final class InformationServiceMain {
    private InformationServiceMain() {
    }

    public static void main(String[] args) throws IOException {
        int port = Integer.parseInt(System.getenv().getOrDefault("E62_INFORMATION_PORT", "8096"));
        boolean testFaults = Boolean.parseBoolean(System.getenv().getOrDefault("E62_TEST_FAULTS", "false"));
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.createContext("/api/v1/", new Handler(new InformationStore(new SimulatedThemis()), testFaults));
        server.start();
        System.out.println("E6.2 Information Service listening at http://127.0.0.1:" + port);
    }

    static final class Handler implements com.sun.net.httpserver.HttpHandler {
        private static final ObjectMapper JSON = new ObjectMapper();
        private static final Set<String> BROWSER_ORIGINS = Set.of("null", "http://localhost:8093", "http://127.0.0.1:8093", "http://localhost:8094", "http://127.0.0.1:8094");
        private final InformationStore store;
        private final boolean testFaults;

        Handler(InformationStore store, boolean testFaults) {
            this.store = store;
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
                headers.set("Access-Control-Allow-Methods", "GET, PUT, POST, OPTIONS");
                headers.set("Access-Control-Allow-Headers", "Content-Type");
            }
            if ("OPTIONS".equals(exchange.getRequestMethod())) {
                respond(exchange, origin == null || BROWSER_ORIGINS.contains(origin) ? 204 : 403, null);
                return;
            }

            try {
                String path = exchange.getRequestURI().getPath();
                String method = exchange.getRequestMethod();
                if (path.matches("/api/v1/notes/[^/]+")) {
                    EntityKey entity = entityFrom(exchange);
                    if ("GET".equals(method)) {
                        if (origin != null && !BROWSER_ORIGINS.contains(origin)) throw new ServiceException(403, "Origin is not permitted");
                        respond(exchange, 200, noteJson(store.get(entity)));
                    } else if ("PUT".equals(method)) {
                        if (origin == null || !BROWSER_ORIGINS.contains(origin)) throw new ServiceException(403, "A permitted Iris origin is required");
                        JsonNode body = readJson(exchange);
                        requireKeys(body, Set.of("operationId", "expectedVersion", "note"));
                        if (!body.path("operationId").isTextual() || !body.path("expectedVersion").canConvertToInt() || !body.path("note").isTextual()) {
                            throw new ServiceException(400, "The update request is malformed");
                        }
                        OperationRecord operation = store.update(entity, body.path("operationId").asText(), body.path("expectedVersion").asInt(), body.path("note").asText());
                        respond(exchange, 200, operationJson(operation));
                    } else {
                        respond(exchange, 405, errorJson("Method not allowed"));
                    }
                    return;
                }

                if (path.matches("/api/v1/operations/[0-9a-fA-F-]{36}") && "GET".equals(method)) {
                    requireLocalInternalRequest(exchange, origin);
                    String operationId = path.substring(path.lastIndexOf('/') + 1);
                    OperationRecord operation = store.getOperation(operationId);
                    respond(exchange, operation == null ? 404 : 200, operation == null ? errorJson("Committed operation not found") : operationJson(operation));
                    return;
                }

                if ("/api/v1/test/faults".equals(path) && "POST".equals(method) && testFaults) {
                    requireLocalInternalRequest(exchange, origin);
                    JsonNode body = readJson(exchange);
                    requireKeys(body, Set.of("mode"));
                    if ("fail-next-persistence".equals(body.path("mode").asText())) {
                        store.failNextPersistence();
                        respond(exchange, 200, errorJson("Persistence failure armed"));
                    } else {
                        respond(exchange, 400, errorJson("Unknown test fault mode"));
                    }
                    return;
                }
                respond(exchange, 404, errorJson("Not found"));
            } catch (ServiceException error) {
                respond(exchange, error.status(), errorJson(error.getMessage()));
            } catch (IllegalArgumentException error) {
                respond(exchange, 400, errorJson("The request is malformed"));
            } catch (Exception error) {
                respond(exchange, 500, errorJson("The information service could not complete the request"));
            } finally {
                exchange.close();
            }
        }

        private static EntityKey entityFrom(HttpExchange exchange) {
            String path = exchange.getRequestURI().getPath();
            String instance = path.substring(path.lastIndexOf('/') + 1);
            var query = exchange.getRequestURI().getRawQuery();
            var parameters = queryParameters(query);
            if (parameters.size() != 2 || !parameters.containsKey("type") || !parameters.containsKey("scope")) {
                throw new ServiceException(400, "Only entity type and scope are accepted");
            }
            return new EntityKey(parameters.get("type"), instance, parameters.get("scope"));
        }

        private static java.util.Map<String, String> queryParameters(String query) {
            var parameters = new java.util.HashMap<String, String>();
            if (query == null) return parameters;
            for (String pair : query.split("&")) {
                String[] parts = pair.split("=", 2);
                if (parts.length != 2) throw new ServiceException(400, "The entity query is malformed");
                String key = java.net.URLDecoder.decode(parts[0], StandardCharsets.UTF_8);
                if (parameters.containsKey(key)) throw new ServiceException(400, "The entity query is malformed");
                parameters.put(key, java.net.URLDecoder.decode(parts[1], StandardCharsets.UTF_8));
            }
            return parameters;
        }

        private static void requireLocalInternalRequest(HttpExchange exchange, String origin) {
            if (origin != null || !exchange.getRemoteAddress().getAddress().isLoopbackAddress()) {
                throw new ServiceException(403, "Internal service access is required");
            }
        }

        private static JsonNode readJson(HttpExchange exchange) throws IOException {
            byte[] body = exchange.getRequestBody().readNBytes(8193);
            if (body.length > 8192) throw new ServiceException(413, "Request body is too large");
            JsonNode json;
            try {
                json = JSON.readTree(body);
            } catch (JsonProcessingException error) {
                throw new ServiceException(400, "Request body is not valid JSON");
            }
            if (json == null || !json.isObject()) throw new ServiceException(400, "A JSON object is required");
            return json;
        }

        private static void requireKeys(JsonNode body, Set<String> allowed) {
            body.fieldNames().forEachRemaining(key -> {
                if (!allowed.contains(key)) throw new ServiceException(400, "Unsupported request field: " + key);
            });
            for (String key : allowed) if (!body.has(key)) throw new ServiceException(400, "Missing request field: " + key);
        }

        private static ObjectNode noteJson(NoteRecord record) {
            ObjectNode json = JSON.createObjectNode();
            json.put("entityType", record.entity().type());
            json.put("entityInstance", record.entity().instance());
            json.put("scope", record.entity().scope());
            json.put("note", record.note());
            json.put("version", record.version());
            return json;
        }

        private static ObjectNode operationJson(OperationRecord record) {
            ObjectNode json = noteJson(new NoteRecord(record.entity(), record.note(), record.version()));
            json.put("operationId", record.operationId());
            json.put("principal", record.principal());
            json.put("role", record.role());
            json.put("committedAt", record.committedAt());
            return json;
        }

        private static ObjectNode errorJson(String message) {
            ObjectNode json = JSON.createObjectNode();
            json.put("error", message);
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