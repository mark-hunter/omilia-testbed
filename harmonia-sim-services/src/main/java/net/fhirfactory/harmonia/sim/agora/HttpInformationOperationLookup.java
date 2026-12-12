package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import net.fhirfactory.harmonia.sim.information.EntityKey;
import net.fhirfactory.harmonia.sim.information.OperationRecord;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Optional;

public final class HttpInformationOperationLookup implements InformationOperationLookup {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final URI baseUri;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();

    public HttpInformationOperationLookup(String baseUrl) {
        this.baseUri = URI.create(baseUrl.endsWith("/") ? baseUrl : baseUrl + "/");
    }

    @Override
    public Optional<OperationRecord> find(String operationId) throws Exception {
        URI uri = baseUri.resolve("api/v1/operations/" + operationId);
        HttpResponse<String> response = http.send(HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(5)).header("Accept", "application/json").GET().build(), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() == 404) return Optional.empty();
        if (response.statusCode() < 200 || response.statusCode() >= 300) throw new IllegalStateException("Information Service operation lookup failed");
        JsonNode json = JSON.readTree(response.body());
        EntityKey entity = new EntityKey(json.path("entityType").asText(), json.path("entityInstance").asText(), json.path("scope").asText());
        return Optional.of(new OperationRecord(
                json.path("operationId").asText(),
                entity,
                json.path("version").asInt(),
                json.path("principal").asText(),
                json.path("role").asText(),
                json.path("note").asText(),
                json.path("committedAt").asText()
        ));
    }
}