<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import Button from "primevue/button";
import Message from "primevue/message";
import Skeleton from "primevue/skeleton";
import Tab from "primevue/tab";
import TabList from "primevue/tablist";
import TabPanel from "primevue/tabpanel";
import TabPanels from "primevue/tabpanels";
import Tabs from "primevue/tabs";
import ActivityCardStack from "./components/ActivityCardStack.vue";
import AttributeGrid from "./components/AttributeGrid.vue";
import EntitySummary from "./components/EntitySummary.vue";
import NoteEditor from "./components/NoteEditor.vue";
import ObservationList from "./components/ObservationList.vue";
import TaskList from "./components/TaskList.vue";
import { fetchEntity, fetchTasks } from "./entityClient.js";
import { buildSourceContext, appForOrigin, createPresentationContext, hostOriginForEmbedding, loadPresentationEndpoints, navigateWithContext, originForLocation, sourcePresentationFor } from "./navigation.js";

const props = defineProps({
  presentation: { type: Object, required: true },
  context: { type: Object, required: true },
});

const entity = ref(null);
const tasks = ref([]);
const loading = ref(false);
const tasksLoading = ref(false);
const error = ref("");
const tasksError = ref("");
const navigationError = ref("");
const activeTab = ref(props.presentation.defaultTab);
const entityRequestVersion = ref(0);
const taskRequestVersion = ref(0);
const entityForSummary = computed(() => entity.value ? { ...entity.value, scope: props.context.entity.scope } : null);
const nextActivity = computed(() => entity.value?.activities?.[0] || null);
let entityController;
let taskController;
let refreshTimer;

watch(() => props.presentation, (presentation) => {
  activeTab.value = presentation.defaultTab;
}, { deep: true });

watch(() => props.context, async (context, _previous, onCleanup) => {
  const entityVersion = ++entityRequestVersion.value;
  const taskVersion = ++taskRequestVersion.value;
  entityController?.abort();
  taskController?.abort();
  entity.value = null;
  tasks.value = [];
  error.value = "";
  tasksError.value = "";
  const entityAbort = new AbortController();
  const taskAbort = new AbortController();
  entityController = entityAbort;
  taskController = taskAbort;
  onCleanup(() => {
    entityAbort.abort();
    taskAbort.abort();
  });
  loading.value = true;
  tasksLoading.value = true;
  const entityRequest = fetchEntity(context, entityAbort.signal);
  const taskRequest = fetchTasks(context, taskAbort.signal);
  const [entityResult, taskResult] = await Promise.allSettled([entityRequest, taskRequest]);
  if (entityAbort.signal.aborted || entityVersion !== entityRequestVersion.value) return;
  if (entityResult.status === "fulfilled") entity.value = entityResult.value;
  else error.value = entityResult.reason instanceof Error ? entityResult.reason.message : "Unable to load entity information.";
  loading.value = false;
  if (!taskAbort.signal.aborted && taskVersion === taskRequestVersion.value) {
    if (taskResult.status === "fulfilled") tasks.value = taskResult.value;
    else tasksError.value = taskResult.reason instanceof Error ? taskResult.reason.message : "Unable to load workflow activity.";
    tasksLoading.value = false;
  }
}, { immediate: true });

function refresh() {
  if (!props.context) return;
  const context = { ...props.context, entity: { ...props.context.entity }, room: { ...props.context.room } };
  entityController?.abort();
  taskController?.abort();
  loadContext(context, true);
}

async function loadContext(context, preserveEntity = false) {
  const entityVersion = ++entityRequestVersion.value;
  const taskVersion = ++taskRequestVersion.value;
  const entityAbort = new AbortController();
  const taskAbort = new AbortController();
  entityController = entityAbort;
  taskController = taskAbort;
  if (!preserveEntity) entity.value = null;
  if (!preserveEntity) tasks.value = [];
  error.value = "";
  tasksError.value = "";
  loading.value = true;
  tasksLoading.value = true;
  const [entityResult, taskResult] = await Promise.allSettled([
    fetchEntity(context, entityAbort.signal),
    fetchTasks(context, taskAbort.signal),
  ]);
  if (!entityAbort.signal.aborted && entityVersion === entityRequestVersion.value) {
    if (entityResult.status === "fulfilled") entity.value = entityResult.value;
    else error.value = entityResult.reason instanceof Error ? entityResult.reason.message : "Unable to load entity information.";
    loading.value = false;
  }
  if (!taskAbort.signal.aborted && taskVersion === taskRequestVersion.value) {
    if (taskResult.status === "fulfilled") tasks.value = taskResult.value;
    else tasksError.value = taskResult.reason instanceof Error ? taskResult.reason.message : "Unable to load workflow activity.";
    tasksLoading.value = false;
  }
}

async function navigateTo(app, page, scope) {
  navigationError.value = "";
  try {
    const endpoints = await loadPresentationEndpoints();
    const sourceApp = appForOrigin(endpoints, originForLocation(window.location));
    if (!sourceApp) throw new Error("This Iris application origin is not registered for contextual navigation.");
    const sourceContext = buildSourceContext(props.context);
    const source = {
      app: sourceApp,
      entity: sourceContext.entity,
      ui: sourcePresentationFor(endpoints, sourceApp, "entity-overview", "attributes"),
    };
    const context = createPresentationContext({
      app,
      entity: props.context.entity,
      ui: { page, scope },
    }, source, { intent: app === "omilia" ? "collaborate" : "inspect" });
    navigateWithContext(context, endpoints, {
      embedded: true,
      hostOrigin: hostOriginForEmbedding(window.location.search, endpoints),
      parentWindow: window.parent,
      location: window.location,
    });
  } catch (failure) {
    navigationError.value = failure instanceof Error ? failure.message : "Unable to navigate to the requested presentation.";
  }
}

function navigateToOmilia() {
  return navigateTo("omilia", "collaboration-room", "timeline");
}

function navigateToWorkflow() {
  return navigateTo("iris-workflow", "workflow-activity", "tasks");
}

onMounted(() => {
  refreshTimer = window.setInterval(refresh, 15000);
});

onUnmounted(() => {
  if (refreshTimer) window.clearInterval(refreshTimer);
  entityController?.abort();
  taskController?.abort();
});
</script>

<template>
  <main class="iris-panel room-view" :data-presentation="presentation.id" aria-labelledby="room-view-title">
    <header class="panel-header room-view-header">
      <div>
        <p class="eyebrow">{{ presentation.title }} · {{ context.room.alias || context.room.identity }}</p>
        <h1 id="room-view-title">{{ entity?.name || "Room information" }}</h1>
      </div>
      <Button icon="pi pi-refresh" label="Refresh" size="small" outlined aria-label="Refresh entity information" @click="refresh" />
    </header>

    <nav class="navigation-actions" aria-label="Related presentations">
      <Button label="Open Omilia collaboration context" size="small" outlined @click="navigateToOmilia" />
      <Button label="Open Iris workflow activity" size="small" outlined @click="navigateToWorkflow" />
    </nav>

    <div class="room-context" aria-label="Room and entity context">
      <span>Room: <code>{{ context.room.alias || context.room.identity }}</code></span>
      <span>Entity: <code>{{ context.entity.instance }}</code></span>
    </div>

    <Message v-if="navigationError" severity="error" :closable="false">{{ navigationError }}</Message>
    <Message v-if="error" severity="error" :closable="false">
      <span>{{ error }}</span>
      <Button label="Retry" size="small" text @click="refresh" />
    </Message>
    <section v-if="presentation.id === 'ClinicalActivityRoomView' && entity" class="clinical-context-strip" aria-label="Clinical room summary">
      <EntitySummary :entity="entityForSummary" compact />
      <aside v-if="nextActivity" class="next-action-card" aria-label="Next care action">
        <span class="eyebrow">Next action</span>
        <strong>{{ nextActivity.title }}</strong>
        <span>{{ nextActivity.when }} · {{ nextActivity.status }}</span>
      </aside>
    </section>

    <div v-if="loading && !entity" class="loading-card" aria-label="Loading entity information">
      <Skeleton width="55%" height="1.3rem" />
      <Skeleton width="35%" height="1rem" />
      <Skeleton height="4rem" />
    </div>
    <template v-else-if="entity">
      <Tabs v-model:value="activeTab" class="room-tabs" :aria-label="`${presentation.title} sections`">
        <TabList>
          <Tab v-for="tab in presentation.tabs" :key="tab.id" :value="tab.id">{{ tab.label }}</Tab>
        </TabList>
        <TabPanels>
          <TabPanel v-for="tab in presentation.tabs" :key="tab.id" :value="tab.id">
            <section v-if="tab.content === 'status'" class="room-tab-content" aria-label="Device status">
              <EntitySummary :entity="entityForSummary" />
              <aside v-if="entity.status.severity === 'danger'" class="status-callout" role="status">
                <strong>Operational attention required</strong>
                <span>{{ entity.status.label }} · review device alerts before resuming activity.</span>
              </aside>
              <AttributeGrid :attributes="entity.attributes" label="Device telemetry" />
            </section>
            <section v-else-if="tab.content === 'activities'" class="room-tab-content" aria-label="Related activities">
              <ActivityCardStack :activities="entity.activities || []" />
            </section>
            <section v-else-if="tab.content === 'device-log'" class="room-tab-content" aria-label="Device log">
              <ObservationList :observations="entity.observations || []" label="Device observations" />
            </section>
            <section v-else-if="tab.content === 'workflow'" class="room-tab-content" aria-label="Workflow">
              <TaskList :tasks="tasks" :loading="tasksLoading" :error="tasksError" />
            </section>
            <section v-else-if="tab.content === 'edit'" class="room-tab-content" aria-label="Edit information">
              <NoteEditor :entity="context.entity" :room-id="context.room.identity" can-publish />
            </section>
            <section v-else-if="tab.content === 'overview'" class="room-tab-content clinical-overview" aria-label="Clinical overview">
              <AttributeGrid :attributes="entity.attributes" label="Clinical room attributes" />
              <ObservationList :observations="entity.observations || []" label="Clinical observations" />
            </section>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </template>
    <p v-else-if="!error && !loading">No entity context is available.</p>
    <footer class="panel-footer">Simulated service · Room context is not authorization</footer>
  </main>
</template>