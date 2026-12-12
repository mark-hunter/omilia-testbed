package net.fhirfactory.harmonia.sim.information;

import net.fhirfactory.harmonia.sim.themis.SimulatedThemis;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

public final class InformationStore {
    private static final Pattern UUID = Pattern.compile("(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$");
    private static final Pattern ENTITY_ID = Pattern.compile("(?i)^urn:uuid:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$");
    private static final Pattern CONTROL = Pattern.compile("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\x7F]");
    private final Map<String, NoteRecord> notes = new ConcurrentHashMap<>();
    private final Map<String, OperationRecord> operations = new ConcurrentHashMap<>();
    private final Map<String, String> operationFingerprints = new ConcurrentHashMap<>();
    private final SimulatedThemis themis;
    private final AtomicBoolean failNextPersistence = new AtomicBoolean();

    public InformationStore(SimulatedThemis themis) {
        this.themis = themis;
        seed(new EntityKey("device", "urn:uuid:50000000-0000-4000-8000-000000000001", "operational"), "No operational note recorded.");
        seed(new EntityKey("room", "urn:uuid:40000000-0000-4000-8000-000000000001", "clinical"), "Triage context is simulated.");
    }

    public NoteRecord get(EntityKey entity) {
        validateEntity(entity);
        return notes.computeIfAbsent(entity.stableKey(), ignored -> new NoteRecord(entity, "No note recorded.", 1));
    }

    public synchronized OperationRecord update(EntityKey entity, String operationId, int expectedVersion, String note) {
        validateEntity(entity);
        if (operationId == null || !UUID.matcher(operationId).matches()) throw new ServiceException(400, "A valid operation ID is required");
        if (expectedVersion < 1) throw new ServiceException(400, "The expected note version is invalid");
        if (note == null || note.isBlank() || note.length() > 280 || CONTROL.matcher(note).find()) {
            throw new ServiceException(422, "The operational note must contain 1 to 280 plain-text characters");
        }

        String normalizedOperationId = operationId.toLowerCase();
        String fingerprint = entity.stableKey() + "|" + expectedVersion + "|" + note;
        OperationRecord previousOperation = operations.get(normalizedOperationId);
        if (previousOperation != null) {
            if (!fingerprint.equals(operationFingerprints.get(normalizedOperationId))) throw new ServiceException(409, "Operation ID was already used with different content");
            return previousOperation;
        }

        String principal = SimulatedThemis.PRINCIPAL;
        String role = SimulatedThemis.ROLE;
        if (!themis.authorizeModification(principal, role, entity)) throw new ServiceException(403, "Information modification was not authorized");
        NoteRecord current = get(entity);
        if (current.version() != expectedVersion) throw new ServiceException(409, "The note changed since it was loaded; refresh before saving");
        if (failNextPersistence.compareAndSet(true, false)) throw new ServiceException(503, "The information service could not persist the change");

        NoteRecord updated = new NoteRecord(entity, note.trim(), current.version() + 1);
        OperationRecord operation = new OperationRecord(normalizedOperationId, entity, updated.version(), principal, role, updated.note(), Instant.now().toString());
        notes.put(entity.stableKey(), updated);
        operationFingerprints.put(normalizedOperationId, fingerprint);
        operations.put(normalizedOperationId, operation);
        return operation;
    }

    public OperationRecord getOperation(String operationId) {
        return operations.get(operationId == null ? "" : operationId.toLowerCase());
    }

    public void failNextPersistence() {
        failNextPersistence.set(true);
    }

    public static void validateEntity(EntityKey entity) {
        if (entity == null || !ENTITY_ID.matcher(entity.instance()).matches() ||
                !SetValues.TYPES.contains(entity.type()) || !SetValues.SCOPES.contains(entity.scope())) {
            throw new ServiceException(400, "The canonical entity reference is invalid");
        }
    }

    private void seed(EntityKey key, String note) {
        notes.put(key.stableKey(), new NoteRecord(key, note, 1));
    }

    private static final class SetValues {
        private static final java.util.Set<String> TYPES = java.util.Set.of("device", "room");
        private static final java.util.Set<String> SCOPES = java.util.Set.of("operational", "clinical", "organisational");
    }
}