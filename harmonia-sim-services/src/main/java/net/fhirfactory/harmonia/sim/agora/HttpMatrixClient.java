package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

public final class HttpMatrixClient implements MatrixClient {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final URI homeserver;
    private final String username;
    private final String password;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private volatile String accessToken;

    public HttpMatrixClient(String homeserver, String username, String password) {
        this.homeserver = URI.create(homeserver.endsWith("/") ? homeserver : homeserver + "/");
        this.username = username;
        this.password = password;
    }

    @Override
    public String resolveRoomAlias(String roomAlias) throws Exception {
        String path = "_matrix/client/v3/directory/room/" + encode(roomAlias);
        JsonNode response = request("GET", path, null, false);
        String roomId = response.path("room_id").asText("");
        if (!roomId.startsWith("!")) throw new IllegalStateException("Matrix did not resolve the configured Room alias");
        return roomId;
    }

    @Override
    public boolean isEncrypted(String roomId) throws Exception {
        String path = "_matrix/client/v3/rooms/" + encode(roomId) + "/state/m.room.encryption";
        HttpResponse<String> response = send("GET", path, null, true);
        if (response.statusCode() == 404) return false;
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("Unable to establish Room encryption state (HTTP " + response.statusCode() + ")");
        }
        return true;
    }

    @Override
    public String sendMessage(String roomId, String transactionId, String messageType, String body) throws Exception {
        ObjectNode event = JSON.createObjectNode();
        event.put("msgtype", messageType);
        event.put("body", body);
        return sendEvent(roomId, transactionId, event);
    }

    @Override
    public String sendEvent(String roomId, String transactionId, JsonNode content) throws Exception {
        String path = "_matrix/client/v3/rooms/" + encode(roomId) + "/send/m.room.message/" + encode(transactionId);
        JsonNode response = request("PUT", path, content, true);
        String eventId = response.path("event_id").asText("");
        if (!eventId.startsWith("$")) throw new IllegalStateException("Matrix accepted the send without returning an event ID");
        return eventId;
    }

    @Override
    public void joinRoom(String roomAlias) throws Exception {
        String path = "_matrix/client/v3/join/" + encode(roomAlias);
        request("POST", path, JSON.createObjectNode(), true);
    }

    @Override
    public String roomMembership(String roomId, String userId) throws Exception {
        String path = "_matrix/client/v3/rooms/" + encode(roomId) + "/state/m.room.member/" + encode(userId);
        HttpResponse<String> response = send("GET", path, null, true);
        if (response.statusCode() == 404) return null;
        if (response.statusCode() < 200 || response.statusCode() >= 300) throw new IllegalStateException("Unable to resolve Matrix Room membership");
        return JSON.readTree(response.body()).path("membership").asText(null);
    }

    @Override
    public void inviteUser(String roomId, String userId) throws Exception {
        ObjectNode invite = JSON.createObjectNode();
        invite.put("user_id", userId);
        request("POST", "_matrix/client/v3/rooms/" + encode(roomId) + "/invite", invite, true);
    }

    @Override
    public void logout() throws Exception {
        if (accessToken == null) return;
        request("POST", "_matrix/client/v3/logout", JSON.createObjectNode(), true);
        accessToken = null;
    }

    private JsonNode request(String method, String path, JsonNode body, boolean authenticated) throws Exception {
        HttpResponse<String> response = send(method, path, body, authenticated);
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("Matrix request failed with HTTP " + response.statusCode());
        }
        return JSON.readTree(response.body());
    }

    private HttpResponse<String> send(String method, String path, JsonNode body, boolean authenticated) throws Exception {
        HttpRequest.Builder request = HttpRequest.newBuilder(homeserver.resolve(path))
                .timeout(Duration.ofSeconds(10))
                .header("Accept", "application/json")
                .header("User-Agent", "omilia-testbed-e6.2-agora/1");
        if (body != null) request.header("Content-Type", "application/json");
        if (authenticated) request.header("Authorization", "Bearer " + token());
        if ("GET".equals(method)) request.GET();
        else request.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(body)));
        return http.send(request.build(), HttpResponse.BodyHandlers.ofString());
    }

    private String token() throws Exception {
        if (accessToken != null) return accessToken;
        synchronized (this) {
            if (accessToken != null) return accessToken;
            if (username == null || username.isBlank() || password == null || password.isBlank()) {
                throw new IllegalStateException("Agora Matrix credentials are not configured");
            }
            ObjectNode login = JSON.createObjectNode();
            login.put("type", "m.login.password");
            login.put("user", username);
            login.put("password", password);
            HttpResponse<String> response = send("POST", "_matrix/client/v3/login", login, false);
            if (response.statusCode() < 200 || response.statusCode() >= 300) throw new IllegalStateException("Agora Matrix login failed");
            accessToken = JSON.readTree(response.body()).path("access_token").asText("");
            if (accessToken.isBlank()) throw new IllegalStateException("Agora Matrix login did not return an access token");
            return accessToken;
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
    }
}