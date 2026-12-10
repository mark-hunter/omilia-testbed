<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import Button from "primevue/button";
import Message from "primevue/message";
import Skeleton from "primevue/skeleton";
import Tag from "primevue/tag";
import { isEmbeddedWindow, parseEntityContext } from "./context.js";
import { fetchEntity } from "./entityClient.js";
import { applyThemeHint } from "./theme.js";

const PUMP_ID = "urn:uuid:50000000-0000-4000-8000-000000000001";
const TRIAGE_ID = "urn:uuid:40000000-0000-4000-8000-000000000001";
const standalone = !isEmbeddedWindow();
const contextState = ref(parseEntityContext(window.location.search, !standalone));
const entity = ref(null);
const loading = ref(false);
const error = ref("");
const activeTab = ref("attributes");
const severityFilter = ref("all");
const observationSort = ref("newest");
const selectedType = ref(contextState.value.context?.entity.type || "device");
const selectedInstance = ref(contextState.value.context?.entity.instance || PUMP_ID);
const selectedScope = ref(contextState.value.context?.entity.scope || "operational");
const requestVersion = ref(0);
let activeController;
let refreshTimer;

const typeOptions = computed(() =>
  selectedType.value === "device"
    ? [{ label: "Infusion Pump IP-042", value: PUMP_ID }]
    : [{ label: "Triage Room 1", value: TRIAGE_ID }],
);
const observations = computed(() => {
  const entries = entity.value?.observations || [];
  const filtered = severityFilter.value === "all" ? entries : entries.filter((item) => item.severity === severityFilter.value);
  return [...filtered].sort((left, right) => {
    const comparison = left.timestamp.localeCompare(right.timestamp);
    return observationSort.value === "newest" ? -comparison : comparison;
  });
});
const statusSeverity = computed(() => {
  const severity = entity.value?.status?.severity;
  return severity === "danger" ? "danger" : severity === "warning" ? "warn" : "success";
});

watch(
  () => contextState.value.context,
  async (context, _previous, onCleanup) => {
    const version = ++requestVersion.value;
    if (activeController) activeController.abort();
    entity.value = null;
    error.value = "";
    if (!context) {
      loading.value = false;
      return;
    }

    applyThemeHint(context.theme);
    const controller = new AbortController();
    activeController = controller;
    onCleanup(() => controller.abort());
    loading.value = true;
    try {
      const result = await fetchEntity(context, controller.signal);
      if (!controller.signal.aborted && version === requestVersion.value) entity.value = result;
    } catch (requestError) {
      if (!controller.signal.aborted && version === requestVersion.value) {
        error.value = requestError instanceof Error ? requestError.message : "Unable to load entity information.";
      }
    } finally {
      if (!controller.signal.aborted && version === requestVersion.value) loading.value = false;
    }
  },
  { immediate: true },
);

watch(selectedType, (type) => {
  if (type === "device") {
    selectedInstance.value = PUMP_ID;
    selectedScope.value = "operational";
  } else {
    selectedInstance.value = TRIAGE_ID;
    selectedScope.value = "clinical";
  }
});

function applyStandaloneContext() {
  const room = selectedType.value === "device"
    ? { id: "!demo-infusion-pump:omilia.local", alias: "#room-infusion-pump:omilia.local" }
    : { id: "!demo-triage:omilia.local", alias: "#room-triage:omilia.local" };
  const url = new URL(window.location.href);
  url.search = "";
  url.searchParams.set("context_version", "1");
  url.searchParams.set("entity_type", selectedType.value);
  url.searchParams.set("entity_instance", selectedInstance.value);
  url.searchParams.set("entity_scope", selectedScope.value);
  url.searchParams.set("room_id", room.id);
  url.searchParams.set("room_alias", room.alias);
  url.searchParams.set("theme", document.documentElement.classList.contains("iris-dark") ? "dark" : "light");
  window.history.pushState({}, "", `${url.pathname}${url.search}`);
  contextState.value = parseEntityContext(url.search, false);
}

function refresh() {
  if (!contextState.value.context) return;
  contextState.value = { ...contextState.value, context: { ...contextState.value.context } };
}

function toggleObservationSort() {
  observationSort.value = observationSort.value === "newest" ? "oldest" : "newest";
}

function onPopState() {
  contextState.value = parseEntityContext(window.location.search, !standalone);
}

onMounted(() => {
  window.addEventListener("popstate", onPopState);
  refreshTimer = window.setInterval(refresh, 15000);
});

onUnmounted(() => {
  window.removeEventListener("popstate", onPopState);
  if (refreshTimer) window.clearInterval(refreshTimer);
  if (activeController) activeController.abort();
});
</script>

<template>
  <main class="iris-panel" aria-labelledby="panel-title">
    <header class="panel-header">
      <div>
        <p class="eyebrow">Harmonia · simulated information</p>
        <h1 id="panel-title">Entity overview</h1>
      </div>
      <Button v-if="contextState.context" icon="pi pi-refresh" label="Refresh" size="small" outlined aria-label="Refresh entity information" @click="refresh" />
    </header>

    <form v-if="standalone" class="context-picker" aria-label="Standalone entity context" @submit.prevent="applyStandaloneContext">
      <label>
        Entity type
        <select v-model="selectedType" aria-label="Entity type">
          <option value="device">Device</option>
          <option value="room">Room</option>
        </select>
      </label>
      <label>
        Entity
        <select v-model="selectedInstance" aria-label="Entity instance">
          <option v-for="option in typeOptions" :key="option.value" :value="option.value">{{ option.label }}</option>
        </select>
      </label>
      <label>
        Scope / function
        <select v-model="selectedScope" aria-label="Entity scope">
          <option value="operational">Operational</option>
          <option value="clinical">Clinical</option>
        </select>
      </label>
      <Button type="submit" label="Load entity" size="small" />
    </form>

    <Message v-if="contextState.status !== 'valid'" severity="warn" :closable="false">
      {{ contextState.reason }}
    </Message>
    <Message v-else-if="error" severity="error" :closable="false">
      <span>{{ error }}</span>
      <Button label="Retry" size="small" text @click="refresh" />
    </Message>

    <section v-if="contextState.context" class="entity-content" aria-live="polite">
      <div v-if="loading" class="loading-card" aria-label="Loading entity information">
        <Skeleton width="55%" height="1.3rem" />
        <Skeleton width="35%" height="1rem" />
        <Skeleton height="4rem" />
      </div>
      <template v-else-if="entity">
        <section class="identity-card" aria-label="Entity identity">
          <div class="identity-copy">
            <p class="eyebrow">{{ entity.type }} · {{ contextState.context.entity.scope }}</p>
            <h2>{{ entity.name }}</h2>
            <code>{{ entity.identity }}</code>
          </div>
          <Tag :value="entity.status.label" :severity="statusSeverity" />
        </section>

        <div class="room-context">
          <span>Room context</span>
          <code>{{ contextState.context.room.alias || contextState.context.room.identity }}</code>
        </div>

        <nav class="panel-tabs" aria-label="Entity information sections">
          <button type="button" :aria-selected="activeTab === 'attributes'" @click="activeTab = 'attributes'">Attributes</button>
          <button type="button" :aria-selected="activeTab === 'activity'" @click="activeTab = 'activity'">Recent activity</button>
        </nav>

        <section v-if="activeTab === 'attributes'" class="attributes-grid" aria-label="Selected attributes">
          <article v-for="attribute in entity.attributes" :key="attribute.label" class="attribute-card">
            <span>{{ attribute.label }}</span>
            <strong>{{ attribute.value }}</strong>
          </article>
        </section>
        <section v-else class="activity-panel" aria-label="Recent observations">
          <label>
            Severity
            <select v-model="severityFilter" aria-label="Filter observation severity">
              <option value="all">All</option>
              <option value="info">Information</option>
              <option value="warning">Warning</option>
              <option value="critical">Critical</option>
            </select>
          </label>
          <table>
            <thead>
              <tr>
                <th><button type="button" @click="toggleObservationSort">Time ({{ observationSort }})</button></th>
                <th>Observation</th>
                <th>Severity</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="observation in observations" :key="observation.id">
                <td>{{ observation.timestamp }}</td>
                <td>{{ observation.text }}</td>
                <td><Tag :value="observation.severity" :severity="observation.severity === 'critical' ? 'danger' : observation.severity === 'warning' ? 'warn' : 'info'" /></td>
              </tr>
              <tr v-if="observations.length === 0"><td colspan="3">No observations match this filter.</td></tr>
            </tbody>
          </table>
        </section>
      </template>
    </section>
    <footer class="panel-footer">Simulated service · Room context is not authorization</footer>
  </main>
</template>