package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

public final class OpenIdVerifier {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String USER_ID = "^@[^:\\s]{1,255}:\\S{1,255}$";
    private final URI homeserver;
    private final HttpClient http;

    public OpenIdVerifier(String homeserver) {
        this(URI.create(homeserver.endsWith("/") ? homeserver : homeserver + "/"), HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build());
    }

    OpenIdVerifier(URI homeserver, HttpClient http) {
        this.homeserver = homeserver;
        this.http = http;
    }

    public String verify(String token) {
        if (token == null || token.isBlank() || token.length() > 4096) {
            throw new MessageActionException(401, "invalid_openid_token", "A valid Matrix OpenID token is required");
        }
        String encodedToken = URLEncoder.encode(token, StandardCharsets.UTF_8);
        HttpRequest request = HttpRequest.newBuilder(homeserver.resolve("_matrix/federation/v1/openid/userinfo?access_token=" + encodedToken))
                .timeout(Duration.ofSeconds(10))
                .header("Accept", "application/json")
                .GET()
                .build();
        try {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 401 || response.statusCode() == 403 || response.statusCode() == 404) {
                throw new MessageActionException(401, "invalid_openid_token", "The Matrix OpenID token is invalid or expired");
            }
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new MessageActionException(503, "identity_service_unavailable", "Agora could not verify the Matrix identity");
            }
            JsonNode identity = JSON.readTree(response.body());
            String userId = identity.path("sub").asText("");
            if (!userId.matches(USER_ID)) {
                throw new MessageActionException(401, "invalid_openid_identity", "The homeserver did not return a valid Matrix user identity");
            }
            return userId;
        } catch (MessageActionException error) {
            throw error;
        } catch (Exception error) {
            throw new MessageActionException(503, "identity_service_unavailable", "Agora could not verify the Matrix identity");
        }
    }
}