<script setup>
import { computed, onMounted, onUnmounted, ref } from "vue";
import DefaultView from "./DefaultView.vue";
import RoomView from "./RoomView.vue";
import { isEmbeddedWindow, parseEntityContext } from "./context.js";
import { parsePresentationRequest, resolvePresentation } from "./presentations/registry.js";

const embedded = isEmbeddedWindow();
const routeVersion = ref(0);
const presentationRequest = ref(parsePresentationRequest(window.location.search));
const entityContext = computed(() => {
  routeVersion.value;
  return parseEntityContext(window.location.search, true);
});
const resolution = computed(() => {
  if (presentationRequest.value.status !== "valid") {
    return { status: "invalid", presentation: null, reason: presentationRequest.value.reason };
  }
  return resolvePresentation(presentationRequest.value.id, {
    embedded,
    entity: entityContext.value.status === "valid" ? entityContext.value.context.entity : null,
  });
});
const showUnavailable = computed(() => embedded && presentationRequest.value.status !== "missing" && resolution.value.status !== "valid");
const roomViewKey = computed(() => {
  const context = entityContext.value.context;
  return context
    ? `${context.room.identity}|${context.entity.instance}|${context.entity.type}|${context.entity.scope}|${resolution.value.presentation?.id || "unavailable"}`
    : "invalid-context";
});

function updateLocation() {
  routeVersion.value += 1;
  presentationRequest.value = parsePresentationRequest(window.location.search);
}

onMounted(() => window.addEventListener("popstate", updateLocation));
onUnmounted(() => window.removeEventListener("popstate", updateLocation));
</script>

<template>
  <RoomView
    v-if="embedded && presentationRequest.status === 'valid' && resolution.status === 'valid'"
    :key="roomViewKey"
    :presentation="resolution.presentation"
    :context="entityContext.context"
  />
  <main v-else-if="showUnavailable" class="iris-panel presentation-unavailable" role="alert">
    <h1>Presentation unavailable</h1>
    <p>{{ resolution.reason || "The requested presentation configuration is invalid." }}</p>
    <p>No entity information was requested.</p>
  </main>
  <DefaultView v-else />
</template>