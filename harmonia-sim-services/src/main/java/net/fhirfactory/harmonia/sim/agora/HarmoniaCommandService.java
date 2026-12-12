package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

public final class HarmoniaCommandService {
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final String ROOM_ID = "^!(?:[^:\\s]{1,255}:\\S{1,255}|[A-Za-z0-9_-]{43})$";
    private static final List<Node> NODES = List.of(
            new Node("node-001", "OPERATIONAL"),
            new Node("node-002", "OPERATIONAL"),
            new Node("node-003", "DEGRADED")
    );

    private final Path roomConfigurationPath;
    private final MatrixClient matrix;
    private final SimulatedThemis themis;
    private final IdentityVerifier identityVerifier;
    private final AtomicBoolean failNextExecution = new AtomicBoolean();

    public HarmoniaCommandService(Path roomConfigurationPath, MatrixClient matrix, OpenIdVerifier openIdVerifier,
                                  SimulatedThemis themis) {
        this(roomConfigurationPath, matrix, openIdVerifier::verify, themis);
    }

    HarmoniaCommandService(Path roomConfigurationPath, MatrixClient matrix, IdentityVerifier identityVerifier,
                           SimulatedThemis themis) {
        this.roomConfigurationPath = roomConfigurationPath;
        this.matrix = matrix;
        this.identityVerifier = identityVerifier;
        this.themis = themis;
    }

    public ObjectNode vocabulary(JsonNode input, String token) {
        String userId = verifyIdentity(token);
        Request request = parseRequest(input, false);
        RoomContext room = resolveManagedRoom(request.roomId(), userId);
        ObjectNode response = JSON.createObjectNode();
        response.put("roomId", request.roomId());
        response.put("roomAlias", room.alias());
        var resources = response.putArray("resources");
        ObjectNode commands = response.putObject("commands");
        if (themis.authorizeHarmoniaCommand(userId, "entity", "Node", "List")) {
            resources.add("entity");
            ObjectNode entity = commands.putObject("entity");
            entity.put("description", "Engineering entities");
            var parameters = entity.putArray("parameters");
            ObjectNode type = parameters.addObject();
            type.put("name", "--type");
            type.put("description", "Entity type");
            type.putArray("values").add("Node");
            ObjectNode action = parameters.addObject();
            action.put("name", "--action");
            action.put("description", "Operation");
            action.putArray("values").add("List");
        }
        return response;
    }

    public ObjectNode execute(JsonNode input, String token) {
        String userId = verifyIdentity(token);
        Request request = parseRequest(input, true);
        ParsedCommand command = parseCommand(request.command());
        RoomContext room = resolveManagedRoom(request.roomId(), userId);
        if (!themis.authorizeHarmoniaCommand(userId, command.resource(), command.type(), command.action())) {
            throw new HarmoniaCommandException(403, "command_not_authorized", "authorisation", "Themis did not authorize this command for the active Role");
        }
        if (failNextExecution.compareAndSet(true, false)) {
            throw new HarmoniaCommandException(503, "command_execution_failed", "execution", "The simulated Harmonia operation failed");
        }

        ObjectNode response = JSON.createObjectNode();
        response.put("status", "success");
        response.put("roomAlias", room.alias());
        response.put("roomId", request.roomId());
        var nodes = response.putArray("nodes");
        NODES.forEach(node -> {
            ObjectNode entry = nodes.addObject();
            entry.put("id", node.id());
            entry.put("status", node.status());
        });
        return response;
    }

    public void failNextExecution() {
        failNextExecution.set(true);
    }

    private String verifyIdentity(String token) {
        try {
            String userId = identityVerifier.verify(token);
            if (userId == null || !userId.matches("^@[^:\\s]{1,255}:\\S{1,255}$")) {
                throw new HarmoniaCommandException(401, "invalid_identity", "identity", "Agora could not establish the authenticated Matrix identity");
            }
            return userId;
        } catch (HarmoniaCommandException error) {
            throw error;
        } catch (MessageActionException error) {
            int status = error.status() == 401 ? 401 : 503;
            String code = status == 401 ? "invalid_identity" : "identity_service_unavailable";
            throw new HarmoniaCommandException(status, code, "identity", status == 401
                    ? "A valid Matrix OpenID identity is required"
                    : "Agora could not verify the Matrix identity");
        } catch (RuntimeException error) {
            throw new HarmoniaCommandException(503, "identity_service_unavailable", "identity", "Agora could not verify the Matrix identity");
        }
    }

    private Request parseRequest(JsonNode input, boolean includesCommand) {
        int expectedSize = includesCommand ? 2 : 1;
        if (input == null || !input.isObject() || input.size() != expectedSize || !input.path("roomId").isTextual() ||
                (includesCommand && !input.path("command").isTextual())) {
            throw new HarmoniaCommandException(400, "command_invalid", "validation", "A Room ID and the required command input are required");
        }
        String roomId = input.path("roomId").asText();
        if (!roomId.matches(ROOM_ID) || roomId.length() > 300) {
            throw new HarmoniaCommandException(400, "command_invalid", "validation", "The Room context is invalid");
        }
        String command = includesCommand ? input.path("command").asText() : null;
        if (includesCommand && (command.isBlank() || command.length() > 512)) {
            throw new HarmoniaCommandException(400, "command_invalid", "validation", "A non-empty supported command is required");
        }
        return new Request(roomId, command);
    }

    private ParsedCommand parseCommand(String input) {
        String[] tokens = input.trim().split("\\s+");
        if (tokens.length < 2 || !"/harmonia".equals(tokens[0]) || !"entity".equals(tokens[1])) {
            throw new HarmoniaCommandException(400, "command_invalid", "validation", "Supported syntax is /harmonia entity --type=Node --action=List");
        }
        if (tokens.length != 4) {
            throw new HarmoniaCommandException(400, "parameter_invalid", "validation", "Exactly --type and --action parameters are required");
        }
        Map<String, String> parameters = new HashMap<>();
        for (int index = 2; index < tokens.length; index++) {
            String token = tokens[index];
            int equals = token.indexOf('=');
            if (equals <= 2 || equals == token.length() - 1) {
                throw new HarmoniaCommandException(400, "parameter_invalid", "validation", "Parameters must use --name=value syntax");
            }
            String name = token.substring(0, equals);
            if (!("--type".equals(name) || "--action".equals(name)) || parameters.putIfAbsent(name, token.substring(equals + 1)) != null) {
                throw new HarmoniaCommandException(400, "parameter_invalid", "validation", "Only one --type and one --action parameter are supported");
            }
        }
        String type = parameters.get("--type");
        String action = parameters.get("--action");
        if (type == null || action == null || !"Node".equals(type) || !"List".equals(action)) {
            throw new HarmoniaCommandException(400, "parameter_invalid", "validation", "This operation requires --type=Node and --action=List");
        }
        return new ParsedCommand("entity", type, action);
    }

    private RoomContext resolveManagedRoom(String roomId, String userId) {
        String alias = findConfiguredAlias(roomId);
        if (alias == null) {
            throw new HarmoniaCommandException(404, "room_not_managed", "context", "The current Room is not managed by Agora");
        }
        try {
            if (!"join".equals(matrix.roomMembership(roomId, userId))) {
                throw new HarmoniaCommandException(403, "room_membership_required", "context", "Join the current Room before using Harmonia commands");
            }
        } catch (HarmoniaCommandException error) {
            throw error;
        } catch (Exception error) {
            throw new HarmoniaCommandException(503, "room_membership_unavailable", "context", "Agora could not verify current Room membership");
        }
        return new RoomContext(alias);
    }

    private String findConfiguredAlias(String roomId) {
        try {
            JsonNode configuration = JSON.readTree(Files.readAllBytes(roomConfigurationPath));
            for (JsonNode room : configuration.path("managedRooms")) {
                String alias = room.path("roomAlias").asText("");
                if (alias.isBlank()) continue;
                if (roomId.equals(matrix.resolveRoomAlias(alias))) return alias;
            }
        } catch (HarmoniaCommandException error) {
            throw error;
        } catch (Exception error) {
            throw new HarmoniaCommandException(503, "room_context_unavailable", "context", "Agora could not resolve the managed Room context");
        }
        return null;
    }

    @FunctionalInterface
    interface IdentityVerifier {
        String verify(String token);
    }

    private record Request(String roomId, String command) {
    }

    private record ParsedCommand(String resource, String type, String action) {
    }

    private record RoomContext(String alias) {
    }

    private record Node(String id, String status) {
    }
}