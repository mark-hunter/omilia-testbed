<script setup>
import { computed, ref, watch } from "vue";
import Button from "primevue/button";
import Message from "primevue/message";
import { createPublicationRequest } from "../../../harmonia-collaboration-contract/collaboration-contract.js";
import { hostOriginFromLocation, publishToOmilia } from "../collaborationClient.js";
import { fetchNote, saveNote } from "../noteClient.js";

const props = defineProps({
  entity: { type: Object, required: true },
  roomId: { type: String, default: "" },
  canPublish: { type: Boolean, default: false },
});

const note = ref("");
const version = ref(0);
const loading = ref(false);
const saving = ref(false);
const loadingError = ref("");
const saveError = ref("");
const saveMessage = ref("");
const publicationMessage = ref("");
const publicationError = ref("");
const comment = ref("");
const pendingSave = ref(null);
const savedOperation = ref(null);
const pendingPublication = ref(null);
const hostOrigin = hostOriginFromLocation();
const canPublish = computed(() => props.canPublish && Boolean(props.roomId) && Boolean(hostOrigin));
const noteLabel = computed(() => props.entity.scope === "operational" ? "Operational note" : `${props.entity.scope} context note`);

watch([
  () => props.entity.type,
  () => props.entity.instance,
  () => props.entity.scope,
], async (_entity, _previous, onCleanup) => {
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  note.value = "";
  version.value = 0;
  loadingError.value = "";
  saveError.value = "";
  saveMessage.value = "";
  publicationMessage.value = "";
  publicationError.value = "";
  pendingSave.value = null;
  savedOperation.value = null;
  pendingPublication.value = null;
  loading.value = true;
  try {
    const result = await fetchNote(props.entity, controller.signal);
    if (!controller.signal.aborted) {
      note.value = result.note;
      version.value = result.version;
    }
  } catch (error) {
    if (!controller.signal.aborted) loadingError.value = error instanceof Error ? error.message : "Unable to load the authoritative note.";
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
}, { immediate: true });

watch(note, (value) => {
  if (savedOperation.value && value !== savedOperation.value.note) {
    savedOperation.value = null;
    pendingPublication.value = null;
    publicationMessage.value = "";
    publicationError.value = "";
  }
});

function newId() {
  if (typeof globalThis.crypto?.randomUUID !== "function") throw new Error("This browser cannot create a secure operation identifier");
  return globalThis.crypto.randomUUID();
}

async function commitNote() {
  const value = note.value.trim();
  if (!value || value.length > 280) {
    saveError.value = "Enter an operational note containing 1 to 280 characters.";
    return null;
  }
  if (savedOperation.value && savedOperation.value.note === value) return savedOperation.value;

  saving.value = true;
  saveError.value = "";
  saveMessage.value = "";
  publicationError.value = "";
  publicationMessage.value = "";
  try {
    const operation = pendingSave.value?.note === value
      ? pendingSave.value
      : { operationId: newId(), expectedVersion: version.value, note: value };
    pendingSave.value = operation;
    const committed = await saveNote(props.entity, operation);
    version.value = committed.version;
    note.value = committed.note;
    pendingSave.value = null;
    savedOperation.value = { operationId: committed.operationId, operationVersion: committed.version, note: committed.note };
    saveMessage.value = `Information saved (version ${committed.version}).`;
    return savedOperation.value;
  } catch (error) {
    saveError.value = error instanceof Error ? error.message : "The information service could not save this note.";
    return null;
  } finally {
    saving.value = false;
  }
}

async function sendPublication(request) {
  publicationMessage.value = "";
  publicationError.value = "";
  try {
    const result = await publishToOmilia(request, { hostOrigin });
    if (result.status !== "published") throw new Error(result.message);
    pendingPublication.value = null;
    publicationMessage.value = result.message;
  } catch (error) {
    publicationError.value = error instanceof Error ? error.message : "Collaboration publication could not be confirmed.";
  }
}

async function saveAndPublish(intent) {
  if (!canPublish.value) {
    publicationError.value = "Collaboration publication is unavailable without an associated Omilia Room.";
    return;
  }
  if (intent === "comment" && !comment.value.trim()) {
    publicationError.value = "Enter commentary to share with the Room.";
    return;
  }
  const committed = await commitNote();
  if (!committed) return;
  if (pendingPublication.value && pendingPublication.value.operationId === committed.operationId &&
      pendingPublication.value.intent === intent && pendingPublication.value.comment === (intent === "comment" ? comment.value.trim() : undefined)) {
    await sendPublication(pendingPublication.value);
    return;
  }
  try {
    const request = createPublicationRequest({
      publicationId: newId(),
      operationId: committed.operationId,
      operationVersion: committed.operationVersion,
      entity: props.entity,
      targetRoomId: props.roomId,
      intent,
      ...(intent === "comment" ? { comment: comment.value.trim() } : {}),
    });
    pendingPublication.value = request;
    await sendPublication(request);
  } catch (error) {
    publicationError.value = error instanceof Error ? error.message : "Unable to prepare the collaboration publication.";
  }
}

async function saveOnly() {
  if (await commitNote()) {
    pendingPublication.value = null;
    publicationMessage.value = "";
    publicationError.value = "";
  }
}

function retryPublication() {
  if (pendingPublication.value) return sendPublication(pendingPublication.value);
}
</script>

<template>
  <section class="note-editor" aria-labelledby="note-editor-title">
    <header>
      <p class="eyebrow">Independent information service</p>
      <h2 id="note-editor-title">{{ noteLabel }}</h2>
    </header>
    <Message v-if="loadingError" severity="error" :closable="false">{{ loadingError }}</Message>
    <div v-if="loading" class="loading-card" aria-label="Loading operational note">Loading saved information…</div>
    <template v-else>
      <p v-if="saveError" class="editor-feedback error" role="alert">Information was not saved: {{ saveError }}</p>
      <p v-if="saveMessage" class="editor-feedback success" role="status">{{ saveMessage }}</p>
      <p v-if="publicationError" class="editor-feedback error" role="alert">Information remains saved. Collaboration publication failed: {{ publicationError }}</p>
      <p v-if="publicationMessage" class="editor-feedback success" role="status">{{ publicationMessage }}</p>
      <label class="note-editor-field">
        {{ noteLabel }}
        <textarea v-model="note" rows="3" maxlength="280" :disabled="saving" aria-label="Operational note" />
      </label>
      <p class="note-editor-hint">{{ note.length }}/280 characters · saved information is authoritative</p>
      <label v-if="canPublish" class="note-editor-field">
        Comment to Room
        <textarea v-model="comment" rows="2" maxlength="500" :disabled="saving" aria-label="Comment to Room" />
      </label>
      <div class="note-editor-actions">
        <Button label="Save" size="small" :loading="saving" :disabled="loading || saving" @click="saveOnly" />
        <Button v-if="canPublish" label="Save and notify" size="small" outlined :loading="saving" :disabled="loading || saving" @click="saveAndPublish('notify')" />
        <Button v-if="canPublish" label="Save and comment" size="small" outlined :loading="saving" :disabled="loading || saving || !comment.trim()" @click="saveAndPublish('comment')" />
        <Button v-if="pendingPublication" label="Retry publication" size="small" text :disabled="saving" @click="retryPublication" />
      </div>
    </template>
    <p v-if="!canPublish" class="standalone-mode-note">
      {{ props.canPublish ? "Room publication is unavailable without a verified Omilia host context." : "Standalone Iris · editing is available; Room publication is unavailable." }}
    </p>
  </section>
</template>

<style scoped>
.note-editor {
  display: grid;
  gap: 0.65rem;
  max-width: 34rem;
  margin: 0 auto;
  padding: 0.5rem;
}

.note-editor header h2 {
  margin: 0.15rem 0 0;
}

.note-editor .eyebrow {
  margin: 0;
  font-size: 0.75rem;
  letter-spacing: 0.06em;
}

.note-editor-field {
  display: grid;
  gap: 0.35rem;
  font-weight: 600;
}

.note-editor-field textarea {
  box-sizing: border-box;
  width: 100%;
  min-height: 4rem;
  padding: 0.65rem;
  border: 1px solid var(--cpd-color-gray-400, #aab0b6);
  border-radius: 0.35rem;
  background: var(--cpd-color-bg-subtle, #fff);
  color: inherit;
  font: inherit;
  resize: vertical;
}

.note-editor-field textarea[aria-label="Comment to Room"] {
  min-height: 3rem;
}

.note-editor-hint,
.standalone-mode-note {
  margin: 0;
  color: var(--cpd-color-text-secondary, #626b73);
  font-size: 0.8rem;
}

.editor-feedback {
  margin: 0;
  font-size: 0.85rem;
}

.editor-feedback.success {
  color: var(--cpd-color-text-success, #16804a);
}

.editor-feedback.error {
  color: var(--cpd-color-text-critical, #b42318);
}

.note-editor-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

:deep(.p-message) {
  margin: 0;
}
</style>