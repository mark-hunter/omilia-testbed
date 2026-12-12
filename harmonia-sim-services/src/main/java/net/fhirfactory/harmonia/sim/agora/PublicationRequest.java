package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import net.fhirfactory.harmonia.sim.information.EntityKey;

import java.util.Set;
import java.util.regex.Pattern;

public record PublicationRequest(
        String publicationId,
        String operationId,
        int operationVersion,
        EntityKey entity,
        String targetRoomId,
        String intent,
        String comment,
        String initiatingUserId
) {
    private static final String CONTRACT = "harmonia.collaboration-publication";
    private static final Pattern UUID = Pattern.compile("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$");
    private static final Pattern ROOM = Pattern.compile("^!(?:[^:\\s]{1,255}:\\S{1,255}|[A-Za-z0-9_-]{43})$");
    private static final Pattern USER = Pattern.compile("^@[A-Za-z0-9._=/-]{1,255}:[A-Za-z0-9.-]{1,255}$");
    private static final Pattern CONTROL = Pattern.compile("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]");
    private static final Set<String> KEYS = Set.of("contract", "version", "publicationId", "operationId", "operationVersion", "entity", "targetRoomId", "intent", "comment", "initiatingUserId");

    public static PublicationRequest parse(JsonNode input) {
        if (input == null || !input.isObject()) throw invalid("A publication request object is required");
        input.fieldNames().forEachRemaining(key -> {
            if (!KEYS.contains(key)) throw invalid("Unsupported publication request field");
        });
        if (!CONTRACT.equals(text(input, "contract")) || !"1".equals(text(input, "version"))) throw invalid("Unsupported publication contract");
        String publicationId = text(input, "publicationId");
        String operationId = text(input, "operationId");
        if (!UUID.matcher(publicationId).matches() || !UUID.matcher(operationId).matches()) throw invalid("Publication and operation IDs must be UUIDs");
        JsonNode version = input.path("operationVersion");
        if (!version.canConvertToInt() || version.asInt() < 1) throw invalid("The committed operation version is invalid");
        JsonNode entityNode = input.path("entity");
        if (!entityNode.isObject()) throw invalid("The canonical entity reference is required");
        entityNode.fieldNames().forEachRemaining(key -> {
            if (!Set.of("type", "instance", "scope").contains(key)) throw invalid("Unsupported entity reference field");
        });
        EntityKey entity = new EntityKey(text(entityNode, "type"), text(entityNode, "instance"), text(entityNode, "scope"));
        try {
            net.fhirfactory.harmonia.sim.information.InformationStore.validateEntity(entity);
        } catch (RuntimeException error) {
            throw invalid("The canonical entity reference is invalid");
        }
        String targetRoomId = text(input, "targetRoomId");
        if (!ROOM.matcher(targetRoomId).matches()) throw invalid("A valid target Room is required");
        String intent = text(input, "intent");
        String comment = input.has("comment") && input.path("comment").isTextual() ? input.path("comment").asText().trim() : null;
        if ("comment".equals(intent)) {
            if (comment == null || comment.isBlank() || comment.length() > 500 || CONTROL.matcher(comment).find()) throw invalid("Commentary must contain 1 to 500 plain-text characters");
        } else if ("notify".equals(intent)) {
            if (input.has("comment")) throw invalid("Notifications must not contain user commentary");
        } else {
            throw invalid("Publication intent must be notify or comment");
        }
        String initiatingUserId = text(input, "initiatingUserId");
        if (!USER.matcher(initiatingUserId).matches()) throw invalid("An authenticated Omilia identity is required");
        return new PublicationRequest(publicationId.toLowerCase(), operationId.toLowerCase(), version.asInt(), entity, targetRoomId, intent, comment, initiatingUserId);
    }

    private static String text(JsonNode node, String key) {
        JsonNode value = node.path(key);
        if (!value.isTextual()) throw invalid("Publication request field is missing or malformed");
        return value.asText();
    }

    private static PublicationException invalid(String message) {
        return new PublicationException(400, "invalid_request", message);
    }
}