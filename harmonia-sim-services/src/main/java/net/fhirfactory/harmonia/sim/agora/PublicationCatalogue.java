package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import net.fhirfactory.harmonia.sim.information.EntityKey;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Map;

public final class PublicationCatalogue {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final Map<String, String> entityLabels = new HashMap<>();
    private final Map<String, String> principals = new HashMap<>();

    public PublicationCatalogue(Path path) throws Exception {
        JsonNode root = JSON.readTree(Files.readAllBytes(path));
        for (JsonNode entity : root.path("entities")) {
            String instance = entity.path("instance").asText();
            String label = entity.path("label").asText();
            if (!instance.isBlank() && !label.isBlank() && label.length() <= 100) entityLabels.put(instance.toLowerCase(), label);
        }
        root.path("principals").fields().forEachRemaining(entry -> {
            if (!entry.getValue().isTextual()) return;
            String label = entry.getValue().asText().trim();
            if (!label.isBlank() && label.length() <= 80) principals.put(entry.getKey(), label);
        });
    }

    public String label(EntityKey entity) {
        return entityLabels.getOrDefault(entity.instance().toLowerCase(), "Managed entity");
    }

    public String principalLabel(String principal) {
        return principals.get(principal);
    }
}