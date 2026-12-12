package net.fhirfactory.harmonia.sim.agora;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import net.fhirfactory.harmonia.sim.information.OperationRecord;
import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;

import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;

public final class PublicationService {
    private static final ObjectMapper JSON = new ObjectMapper();
    private final InformationOperationLookup information;
    private final ConfiguredDestinationResolver destinations;
    private final MatrixClient matrix;
    private final PublicationCatalogue catalogue;
    private final SimulatedThemis themis;
    private final Map<String, LedgerEntry> ledger = new ConcurrentHashMap<>();
    private final Map<String, String> operationPublications = new ConcurrentHashMap<>();
    private final AtomicBoolean failNextMatrix = new AtomicBoolean();
    private final AtomicBoolean loseNextResponseAfterSend = new AtomicBoolean();

    public PublicationService(InformationOperationLookup information, ConfiguredDestinationResolver destinations, MatrixClient matrix,
                              PublicationCatalogue catalogue, SimulatedThemis themis) {
        this.information = information;
        this.destinations = destinations;
        this.matrix = matrix;
        this.catalogue = catalogue;
        this.themis = themis;
    }

    public synchronized PublicationResult publish(JsonNode input) {
        PublicationRequest request = PublicationRequest.parse(input);
        String principalLabel = catalogue.principalLabel(request.initiatingUserId());
        if (principalLabel == null) throw new PublicationException(403, "identity_not_authorized", "The authenticated user is not enabled for this simulation");
        String fingerprint = fingerprint(request);
        LedgerEntry previous = ledger.get(request.publicationId());
        if (previous != null) {
            if (!previous.fingerprint.equals(fingerprint)) throw new PublicationException(409, "publication_id_conflict", "Publication ID was reused with different content");
            return previous.result;
        }
        String priorPublication = operationPublications.get(request.operationId());
        if (priorPublication != null && !priorPublication.equals(request.publicationId())) {
            throw new PublicationException(409, "operation_already_published", "This information operation already has a publication");
        }

        OperationRecord operation;
        try {
            Optional<OperationRecord> committed = information.find(request.operationId());
            if (committed.isEmpty()) throw new PublicationException(409, "operation_not_committed", "The information change is not committed");
            operation = committed.get();
        } catch (PublicationException error) {
            throw error;
        } catch (Exception error) {
            throw new PublicationException(503, "information_service_unavailable", "Agora could not verify the information operation");
        }
        if (!request.operationId().equalsIgnoreCase(operation.operationId()) || request.operationVersion() != operation.version() ||
                !request.entity().equals(operation.entity())) {
            throw new PublicationException(403, "operation_mismatch", "The committed information operation does not match this publication request");
        }

        ConfiguredDestinationResolver.Destination destination;
        try {
            destination = destinations.resolve(request.entity());
            if (!destination.roomId().equals(request.targetRoomId())) throw new PublicationException(403, "room_context_mismatch", "The requested Room does not match the entity's Agora collaboration context");
            if (matrix.isEncrypted(destination.roomId())) throw new PublicationException(409, "encrypted_room_unsupported", "This prototype cannot publish into encrypted Rooms");
        } catch (PublicationException error) {
            throw error;
        } catch (Exception error) {
            throw new PublicationException(503, "destination_unavailable", "Agora could not resolve and verify the collaboration destination");
        }

        if (!themis.authorizePublication(operation.principal(), request.initiatingUserId(), operation.role(), operation.entity(), request.intent(), destination.roomId())) {
            throw new PublicationException(403, "publication_not_authorized", "Themis did not authorize publication to this Room");
        }

        if (failNextMatrix.compareAndSet(true, false)) throw new PublicationException(503, "matrix_publication_failed", "Information is saved, but Matrix publication failed");
        String messageType = "notify".equals(request.intent()) ? "m.notice" : "m.text";
        String body = "notify".equals(request.intent())
                ? catalogue.label(request.entity()) + "\nOperational note updated by " + principalLabel + "."
                : "Comment by " + principalLabel + ": " + request.comment();
        try {
            String eventId = matrix.sendMessage(destination.roomId(), request.publicationId(), messageType, body);
            PublicationResult result = new PublicationResult(request.publicationId(), "published", "Published to " + destination.roomAlias() + ".", eventId);
            ledger.put(request.publicationId(), new LedgerEntry(fingerprint, result));
            operationPublications.put(request.operationId(), request.publicationId());
            return result;
        } catch (Exception error) {
            throw new PublicationException(503, "matrix_publication_failed", "Information is saved, but Matrix publication failed");
        }
    }

    public void failNextMatrixPublication() {
        failNextMatrix.set(true);
    }

    public void loseNextResponseAfterSend() {
        loseNextResponseAfterSend.set(true);
    }

    public boolean consumeResponseLossAfterSend() {
        return loseNextResponseAfterSend.compareAndSet(true, false);
    }

    public ObjectNode resultJson(PublicationResult result) {
        ObjectNode json = JSON.createObjectNode();
        json.put("contract", "harmonia.collaboration-publication");
        json.put("version", "1");
        json.put("publicationId", result.publicationId());
        json.put("status", result.status());
        json.put("message", result.message());
        if (result.eventId() != null) json.put("eventId", result.eventId());
        return json;
    }

    private static String fingerprint(PublicationRequest request) {
        return request.operationId() + "|" + request.operationVersion() + "|" + request.entity().stableKey() + "|" + request.targetRoomId() +
                "|" + request.intent() + "|" + request.comment() + "|" + request.initiatingUserId();
    }

    private record LedgerEntry(String fingerprint, PublicationResult result) {
    }
}