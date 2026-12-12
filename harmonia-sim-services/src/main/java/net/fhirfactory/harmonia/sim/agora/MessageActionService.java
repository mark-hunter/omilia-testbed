package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import net.fhirfactory.harmonia.sim.information.EntityKey;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.Clock;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class MessageActionService {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ACTION_ID = "^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$";
    private static final String ROOM_ID = "^!(?:[^:\\s]{1,255}:\\S{1,255}|[A-Za-z0-9_-]{43})$";
    private static final String EVENT_ID = "^\\$\\S{1,254}$";
    private final MatrixClient matrix;
    private final OpenIdVerifier openIdVerifier;
    private final SimulatedThemis themis;
    private final Path registryPath;
    private final Clock clock;
    private final Map<String, ActionRecord> actions = new HashMap<>();

    public MessageActionService(MatrixClient matrix, OpenIdVerifier openIdVerifier, SimulatedThemis themis, Path registryPath) throws IOException {
        this(matrix, openIdVerifier, themis, registryPath, Clock.systemUTC());
    }

    MessageActionService(MatrixClient matrix, OpenIdVerifier openIdVerifier, SimulatedThemis themis, Path registryPath, Clock clock) throws IOException {
        this.matrix = matrix;
        this.openIdVerifier = openIdVerifier;
        this.themis = themis;
        this.registryPath = registryPath;
        this.clock = clock;
        load();
    }

    public synchronized List<String> createDemoMessages(String roomId, EntityKey entity, String entityLabel) throws Exception {
        String acknowledgeId = UUID.randomUUID().toString();
        String deniedId = UUID.randomUUID().toString();
        String expiredId = UUID.randomUUID().toString();
        List<String> eventIds = new ArrayList<>();
        String richEvent = matrix.sendEvent(roomId, "e63-rich-" + UUID.randomUUID(), RichMessageCatalogue.richMessage(entityLabel, entity, acknowledgeId, deniedId));
        Instant expires = clock.instant().plus(1, ChronoUnit.HOURS);
        actions.put(acknowledgeId, new ActionRecord(acknowledgeId, "acknowledge", roomId, richEvent, entity, expires, false));
        actions.put(deniedId, new ActionRecord(deniedId, "silence-alarm", roomId, richEvent, entity, expires, false));
        persist();
        eventIds.add(richEvent);

        String expiredEvent = matrix.sendEvent(roomId, "e63-expired-" + UUID.randomUUID(), RichMessageCatalogue.expiredActionMessage(entityLabel, expiredId));
        actions.put(expiredId, new ActionRecord(expiredId, "acknowledge", roomId, expiredEvent, entity, clock.instant().minus(1, ChronoUnit.SECONDS), false));
        persist();
        eventIds.add(expiredEvent);
        return List.copyOf(eventIds);
    }

    public synchronized List<String> createIconDemoMessages(String roomId, EntityKey entity, String entityLabel) throws Exception {
        String acknowledgeId = UUID.randomUUID().toString();
        String deniedId = UUID.randomUUID().toString();
        List<String> eventIds = new ArrayList<>();
        String iconEvent = matrix.sendEvent(roomId, "e64-icons-" + UUID.randomUUID(),
                RichMessageCatalogue.iconMessage(entityLabel, entity, acknowledgeId, deniedId));
        Instant expires = clock.instant().plus(1, ChronoUnit.HOURS);
        actions.put(acknowledgeId, new ActionRecord(acknowledgeId, "acknowledge", roomId, iconEvent, entity, expires, false));
        actions.put(deniedId, new ActionRecord(deniedId, "silence-alarm", roomId, iconEvent, entity, expires, false));
        persist();
        eventIds.add(iconEvent);

        String edgeEvent = matrix.sendEvent(roomId, "e64-icon-edge-" + UUID.randomUUID(),
                RichMessageCatalogue.iconEdgeCaseMessage(entity));
        eventIds.add(edgeEvent);
        return List.copyOf(eventIds);
    }

    public synchronized ActionResult execute(JsonNode input, String token) {
        ActionRequest request = ActionRequest.parse(input);
        String userId = openIdVerifier.verify(token);
        ActionRecord action = actions.get(request.actionId());
        if (action == null) throw new MessageActionException(404, "action_unavailable", "This message action is unavailable");
        if (!action.roomId().equals(request.roomId()) || !action.eventId().equals(request.eventId())) {
            throw new MessageActionException(409, "action_context_mismatch", "This action does not belong to the selected Room message");
        }
        if (!action.expiresAt().isAfter(clock.instant())) throw new MessageActionException(410, "action_expired", "This message action has expired");
        if (action.completed()) throw new MessageActionException(409, "action_already_completed", "This message action has already been completed");

        try {
            if (!"join".equals(matrix.roomMembership(action.roomId(), userId))) {
                throw new MessageActionException(403, "room_membership_required", "Join the message Room before using this action");
            }
        } catch (MessageActionException error) {
            throw error;
        } catch (Exception error) {
            throw new MessageActionException(503, "room_membership_unavailable", "Agora could not verify Room membership");
        }
        if (!themis.authorizeMessageAction(userId, action.operation(), action.entity())) {
            throw new MessageActionException(403, "action_not_authorized", "Themis did not authorize this operation");
        }

        ActionRecord completed = new ActionRecord(action.actionId(), action.operation(), action.roomId(), action.eventId(), action.entity(), action.expiresAt(), true);
        actions.put(action.actionId(), completed);
        persist();
        String outcome = "acknowledge".equals(action.operation()) ? "Acknowledged for " + action.entity().type() + " " + action.entity().instance() + "." : "Operation completed.";
        ObjectNode reply = JSON.createObjectNode();
        reply.put("msgtype", "m.notice");
        reply.put("body", outcome);
        ObjectNode relation = reply.putObject("m.relates_to");
        relation.putObject("m.in_reply_to").put("event_id", action.eventId());
        try {
            matrix.sendEvent(action.roomId(), "e63-action-result-" + UUID.randomUUID(), reply);
        } catch (Exception error) {
            throw new MessageActionException(503, "action_completed_reply_unavailable", "The action completed, but its Room outcome could not be posted");
        }
        return new ActionResult("completed", outcome);
    }

    private void load() throws IOException {
        if (!Files.exists(registryPath)) return;
        JsonNode root = JSON.readTree(Files.readAllBytes(registryPath));
        if (root == null || root.path("version").asInt(-1) != 1 || !root.path("actions").isArray() || root.path("actions").size() > 10_000) {
            throw new IOException("Message action registry has an unsupported format");
        }
        for (JsonNode node : root.path("actions")) {
            String id = node.path("actionId").asText("");
            JsonNode entity = node.path("entity");
            if (!id.matches(ACTION_ID)) throw new IOException("Message action registry contains an invalid action ID");
            ActionRecord record = new ActionRecord(id, node.path("operation").asText(""), node.path("roomId").asText(""),
                    node.path("eventId").asText(""), new EntityKey(entity.path("type").asText(""), entity.path("instance").asText(""), entity.path("scope").asText("")),
                    Instant.parse(node.path("expiresAt").asText("")), node.path("completed").asBoolean(false));
            actions.put(id, record);
        }
    }

    private void persist() {
        ObjectNode root = JSON.createObjectNode();
        root.put("version", 1);
        var savedActions = root.putArray("actions");
        actions.values().stream().sorted((left, right) -> left.actionId().compareTo(right.actionId())).forEach(action -> {
            ObjectNode node = savedActions.addObject();
            node.put("actionId", action.actionId());
            node.put("operation", action.operation());
            node.put("roomId", action.roomId());
            node.put("eventId", action.eventId());
            node.put("expiresAt", action.expiresAt().toString());
            node.put("completed", action.completed());
            ObjectNode entity = node.putObject("entity");
            entity.put("type", action.entity().type());
            entity.put("instance", action.entity().instance());
            entity.put("scope", action.entity().scope());
        });
        Path temporary = registryPath.resolveSibling(registryPath.getFileName() + ".tmp");
        try {
            Files.createDirectories(registryPath.toAbsolutePath().getParent());
            JSON.writeValue(temporary.toFile(), root);
            try {
                Files.move(temporary, registryPath, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
            } catch (IOException ignored) {
                Files.move(temporary, registryPath, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException error) {
            throw new MessageActionException(500, "action_registry_unavailable", "Agora could not persist message action state");
        }
    }

    private record ActionRecord(String actionId, String operation, String roomId, String eventId, EntityKey entity, Instant expiresAt, boolean completed) {
    }

    private record ActionRequest(String actionId, String roomId, String eventId) {
        private static ActionRequest parse(JsonNode input) {
            if (input == null || !input.isObject() || input.size() != 3 || !input.path("actionId").isTextual() ||
                    !input.path("roomId").isTextual() || !input.path("eventId").isTextual()) {
                throw new MessageActionException(400, "invalid_request", "An action ID, Room ID, and message event ID are required");
            }
            String actionId = input.path("actionId").asText();
            String roomId = input.path("roomId").asText();
            String eventId = input.path("eventId").asText();
            if (!actionId.matches(ACTION_ID) || !roomId.matches(ROOM_ID) || !eventId.matches(EVENT_ID)) {
                throw new MessageActionException(400, "invalid_request", "The message action context is invalid");
            }
            return new ActionRequest(actionId, roomId, eventId);
        }
    }

    public record ActionResult(String status, String message) {
    }
}