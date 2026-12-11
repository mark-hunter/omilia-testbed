<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import Button from "primevue/button";
import Message from "primevue/message";
import Skeleton from "primevue/skeleton";
import Tag from "primevue/tag";
import { isEmbeddedWindow, parseEntityContext } from "./context.js";
import { fetchEntity, fetchTasks } from "./entityClient.js";
import {
  appForOrigin,
  createPresentationContext,
  hostOriginForEmbedding,
  loadPresentationEndpoints,
  navigateWithContext,
  originForLocation,
  parseNavigationContext,
  returnUrl,
  serializeScopeChange,
  sourcePresentationFor,
  validatePageContext,
} from "./navigation.js";
import { applyThemeHint } from "./theme.js";

const PUMP_ID = "urn:uuid:50000000-0000-4000-8000-000000000001";
const TRIAGE_ID = "urn:uuid:40000000-0000-4000-8000-000000000001";
const WARD_ID = "urn:uuid:60000000-0000-4000-8000-000000000001";
const standalone = !isEmbeddedWindow();
const navigationState = ref(parseNavigationContext(window.location.search));
const navigationEndpoints = ref(new Map());
const navigationError = ref("");
const pageContext = ref(null);
const initialLegacyContext = parseEntityContext(window.location.search, !standalone);
const contextState = ref(navigationState.value.status === "missing"
  ? initialLegacyContext
  : navigationState.value.status === "invalid"
    ? { status: "invalid", context: null, reason: `Invalid navigation context: ${navigationState.value.reason}` }
    : { status: "pending", context: null, reason: "Validating contextual destination…" });
const entity = ref(null);
const loading = ref(false);
const error = ref("");
const activeTab = ref(navigationState.value.context?.target.ui.scope || "attributes");
const severityFilter = ref("all");
const observationSort = ref("newest");
const tasks = ref([]);
const tasksLoading = ref(false);
const tasksError = ref("");
const selectedType = ref(contextState.value.context?.entity.type || "device");
const selectedInstance = ref(contextState.value.context?.entity.instance || PUMP_ID);
const selectedScope = ref(contextState.value.context?.entity.scope || "operational");
const requestVersion = ref(0);
const taskRequestVersion = ref(0);
const contextualMode = computed(() => navigationState.value.status !== "missing");
const currentPage = computed(() => navigationState.value.status === "valid" ? navigationState.value.context.target.ui.page : "entity-overview");
const supportedScopeOptions = computed(() => currentPage.value === "workflow-activity"
  ? [{ value: "tasks", label: "Tasks" }, { value: "timeline", label: "Timeline" }]
  : [{ value: "attributes", label: "Attributes" }, { value: "activity", label: "Recent activity" }]);
const sourcePresentation = computed(() => {
  const source = pageContext.value?.source;
  return source ? `${source.app} · ${source.ui.page} / ${source.ui.scope}` : "";
});
const returnHref = computed(() => {
  if (!pageContext.value || !navigationEndpoints.value.size) return null;
  try {
    return returnUrl(pageContext.value, navigationEndpoints.value);
  } catch {
    return null;
  }
});
let activeController;
let taskController;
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
  () => contextState.value,
  async (state, _previous, onCleanup) => {
    const version = ++requestVersion.value;
    if (activeController) activeController.abort();
    entity.value = null;
    error.value = "";
    if (state.status !== "valid" || !state.context) {
      loading.value = false;
      return;
    }

    const context = state.context;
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

watch(
  [() => contextState.value.status, () => contextState.value.context?.entity.instance, currentPage, activeTab],
  async ([status, _identity, page, scope], _previous, onCleanup) => {
    const version = ++taskRequestVersion.value;
    if (taskController) taskController.abort();
    tasks.value = [];
    tasksError.value = "";
    if (status !== "valid" || page !== "workflow-activity" || scope !== "tasks") {
      tasksLoading.value = false;
      return;
    }
    const controller = new AbortController();
    taskController = controller;
    onCleanup(() => controller.abort());
    tasksLoading.value = true;
    try {
      const result = await fetchTasks(contextState.value.context, controller.signal);
      if (!controller.signal.aborted && version === taskRequestVersion.value) tasks.value = result;
    } catch (requestError) {
      if (!controller.signal.aborted && version === taskRequestVersion.value) {
        tasksError.value = requestError instanceof Error ? requestError.message : "Unable to load workflow activity.";
      }
    } finally {
      if (!controller.signal.aborted && version === taskRequestVersion.value) tasksLoading.value = false;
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

function contextForNavigation(context) {
  return {
    version: "1",
    entity: context.entity,
    room: context.room || { identity: "", alias: null },
    theme: context.theme || "light",
  };
}

async function applyLocationContext(search) {
  const parsed = parseNavigationContext(search);
  navigationState.value = parsed;
  navigationError.value = "";
  pageContext.value = null;
  if (parsed.status === "missing") {
    activeTab.value = "attributes";
    contextState.value = parseEntityContext(search, !standalone);
    return;
  }
  if (parsed.status === "invalid") {
    contextState.value = { status: "invalid", context: null, reason: `Invalid navigation context: ${parsed.reason}` };
    return;
  }

  contextState.value = { status: "pending", context: null, reason: "Validating contextual destination…" };
  try {
    const endpoints = navigationEndpoints.value.size ? navigationEndpoints.value : await loadPresentationEndpoints();
    navigationEndpoints.value = endpoints;
    const validated = validatePageContext(parsed.context, endpoints, window.location);
    pageContext.value = validated;
    navigationState.value = { status: "valid", context: validated, reason: "" };
    activeTab.value = validated.target.ui.scope;
    contextState.value = { status: "valid", reason: "", context: contextForNavigation(validated.target) };
  } catch (navigationFailure) {
    const reason = navigationFailure instanceof Error ? navigationFailure.message : "The requested presentation is unsupported.";
    navigationError.value = reason;
    navigationState.value = { status: "invalid", context: null, reason };
    contextState.value = { status: "invalid", context: null, reason };
  }
}

function changePresentationScope(scope) {
  if (!supportedScopeOptions.value.some((option) => option.value === scope)) return;
  if (navigationState.value.status === "valid") {
    try {
      const encoded = serializeScopeChange(pageContext.value, scope);
      const url = new URL(window.location.href);
      url.searchParams.set("hnc", encoded);
      window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      const updated = { ...pageContext.value, target: { ...pageContext.value.target, ui: { ...pageContext.value.target.ui, scope } } };
      pageContext.value = updated;
      navigationState.value = { status: "valid", context: updated, reason: "" };
    } catch (navigationFailure) {
      navigationError.value = navigationFailure instanceof Error ? navigationFailure.message : "The presentation scope is unsupported.";
      return;
    }
  }
  activeTab.value = scope;
}

async function navigateTo(app, page, scope, targetEntity = contextState.value.context?.entity) {
  if (!targetEntity) return;
  navigationError.value = "";
  try {
    const endpoints = navigationEndpoints.value.size ? navigationEndpoints.value : await loadPresentationEndpoints();
    navigationEndpoints.value = endpoints;
    const sourceApp = pageContext.value?.target.app || appForOrigin(endpoints, originForLocation(window.location));
    if (!sourceApp) throw new Error("This Iris application origin is not registered for contextual navigation.");
    const sourceEntity = contextState.value.context.entity;
    const priorSource = pageContext.value?.source;
    const sourceUi = sourcePresentationFor(
      endpoints,
      sourceApp,
      pageContext.value?.target.ui.page || currentPage.value,
      pageContext.value?.target.ui.scope || activeTab.value,
    );
    const source = {
      app: sourceApp,
      entity: sourceEntity,
      ui: sourceUi,
      ...(priorSource && priorSource.app !== sourceApp ? {
        returnTo: {
          app: priorSource.app,
          ...(priorSource.entity ? { entity: priorSource.entity } : {}),
          ui: priorSource.ui,
        },
      } : {}),
    };
    const context = createPresentationContext({
      app,
      entity: targetEntity,
      ui: { page, scope },
    }, source, { intent: app === "omilia" ? "collaborate" : "inspect" });
    navigateWithContext(context, endpoints, {
      embedded: !standalone,
      hostOrigin: hostOriginForEmbedding(window.location.search, endpoints),
      parentWindow: window.parent,
      location: window.location,
    });
  } catch (navigationFailure) {
    navigationError.value = navigationFailure instanceof Error ? navigationFailure.message : "Unable to navigate to the requested presentation.";
  }
}

function navigateToOmilia() {
  return navigateTo("omilia", "collaboration-room", "timeline");
}

function navigateToOtherIris() {
  return currentPage.value === "workflow-activity"
    ? navigateTo("iris-entity-panel", "entity-overview", "attributes")
    : navigateTo("iris-workflow", "workflow-activity", "tasks");
}

function navigateToWard() {
  return navigateTo("iris-entity-panel", "entity-overview", "attributes", {
    type: "location",
    instance: WARD_ID,
    scope: "clinical",
  });
}

function refresh() {
  if (!contextState.value.context) return;
  contextState.value = { ...contextState.value, context: { ...contextState.value.context } };
}

function toggleObservationSort() {
  observationSort.value = observationSort.value === "newest" ? "oldest" : "newest";
}

function onPopState() {
  applyLocationContext(window.location.search);
}

onMounted(() => {
  window.addEventListener("popstate", onPopState);
  if (navigationState.value.status !== "missing") applyLocationContext(window.location.search);
  refreshTimer = window.setInterval(refresh, 15000);
});

onUnmounted(() => {
  window.removeEventListener("popstate", onPopState);
  if (refreshTimer) window.clearInterval(refreshTimer);
  if (activeController) activeController.abort();
  if (taskController) taskController.abort();
});
</script>

<template>
  <main class="iris-panel" aria-labelledby="panel-title">
    <header class="panel-header">
      <div>
        <p class="eyebrow">Harmonia · simulated information</p>
        <h1 id="panel-title">{{ currentPage === "workflow-activity" ? "Workflow activity" : "Entity overview" }}</h1>
      </div>
      <Button v-if="contextState.context" icon="pi pi-refresh" label="Refresh" size="small" outlined aria-label="Refresh entity information" @click="refresh" />
    </header>

    <form v-if="standalone && !contextualMode" class="context-picker" aria-label="Standalone entity context" @submit.prevent="applyStandaloneContext">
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
    <Message v-else-if="navigationError" severity="error" :closable="false">
      {{ navigationError }}
    </Message>
    <Message v-else-if="error" severity="error" :closable="false">
      <span>{{ error }}</span>
      <Button label="Retry" size="small" text @click="refresh" />
    </Message>

    <div v-if="pageContext" class="source-context" aria-label="Navigation source context">
      <span>Source: {{ sourcePresentation }}</span>
      <a v-if="returnHref" :href="returnHref">Return to source</a>
    </div>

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

        <nav class="navigation-actions" aria-label="Related presentations">
          <Button label="Open Omilia collaboration context" size="small" outlined @click="navigateToOmilia" />
          <Button
            :label="currentPage === 'workflow-activity' ? 'Open Iris entity overview' : 'Open Iris workflow activity'"
            size="small"
            outlined
            @click="navigateToOtherIris"
          />
          <Button v-if="contextState.context.entity.instance !== WARD_ID" label="Inspect Ward 4B" size="small" text @click="navigateToWard" />
        </nav>

        <div v-if="!contextualMode" class="room-context">
          <span>Room context</span>
          <code>{{ contextState.context.room.alias || contextState.context.room.identity }}</code>
        </div>

        <nav class="panel-tabs" :aria-label="currentPage === 'workflow-activity' ? 'Workflow sections' : 'Entity information sections'">
          <button
            v-for="option in supportedScopeOptions"
            :key="option.value"
            type="button"
            :aria-selected="activeTab === option.value"
            @click="changePresentationScope(option.value)"
          >{{ option.label }}</button>
        </nav>

        <section v-if="currentPage === 'workflow-activity' && activeTab === 'tasks'" class="activity-panel" aria-label="Workflow tasks">
          <div v-if="tasksLoading" class="loading-card" role="status">Loading workflow tasks…</div>
          <Message v-else-if="tasksError" severity="warn" :closable="false">{{ tasksError }}</Message>
          <ul v-else-if="tasks.length" class="task-list">
            <li v-for="task in tasks" :key="task.id" class="attribute-card">
              <strong>{{ task.title }}</strong>
              <span>{{ task.status }} · {{ task.owner }}</span>
              <span>Due {{ task.due }}</span>
            </li>
          </ul>
          <p v-else>No workflow tasks are available for this entity.</p>
        </section>
        <section v-else-if="currentPage === 'entity-overview' && activeTab === 'attributes'" class="attributes-grid" aria-label="Selected attributes">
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