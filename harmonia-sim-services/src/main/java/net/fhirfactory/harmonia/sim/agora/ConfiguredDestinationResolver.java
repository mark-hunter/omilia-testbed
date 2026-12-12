package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import net.fhirfactory.harmonia.sim.information.EntityKey;

import java.nio.file.Files;
import java.nio.file.Path;

public final class ConfiguredDestinationResolver {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final Path configurationPath;
    private final MatrixClient matrix;

    public ConfiguredDestinationResolver(Path configurationPath, MatrixClient matrix) {
        this.configurationPath = configurationPath;
        this.matrix = matrix;
    }

    public Destination resolve(EntityKey entity) throws Exception {
        JsonNode configuration = JSON.readTree(Files.readAllBytes(configurationPath));
        for (JsonNode room : configuration.path("managedRooms")) {
            String alias = room.path("roomAlias").asText("");
            if (alias.isBlank()) continue;
            boolean configured = false;
            for (JsonNode mappedEntity : room.path("entities")) {
                if (entity.type().equals(mappedEntity.path("type").asText()) && entity.instance().equalsIgnoreCase(mappedEntity.path("instance").asText())) {
                    configured = true;
                    break;
                }
            }
            if (!configured) continue;
            boolean scopeAllowed = false;
            for (JsonNode container : room.path("containers")) {
                JsonNode contextEntity = container.path("context").path("entity");
                if (container.path("enabled").asBoolean(false) &&
                        entity.type().equals(contextEntity.path("type").asText()) &&
                        entity.instance().equalsIgnoreCase(contextEntity.path("instance").asText()) &&
                        entity.scope().equals(contextEntity.path("scope").asText())) {
                    scopeAllowed = true;
                    break;
                }
            }
            if (!scopeAllowed) throw new PublicationException(403, "entity_scope_not_managed", "This entity scope is not associated with the configured Room");
            return new Destination(alias, matrix.resolveRoomAlias(alias));
        }
        throw new PublicationException(403, "entity_not_managed", "The entity is not managed by an Agora Room");
    }

    public record Destination(String roomAlias, String roomId) {
    }
}