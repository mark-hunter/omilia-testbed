<script setup>
import { computed, ref } from "vue";
import Tag from "primevue/tag";

const props = defineProps({
  observations: { type: Array, default: () => [] },
  label: { type: String, default: "Recent observations" },
});

const severityFilter = ref("all");
const sortOrder = ref("newest");
const visibleObservations = computed(() => {
  const filtered = severityFilter.value === "all"
    ? props.observations
    : props.observations.filter((item) => item.severity === severityFilter.value);
  return [...filtered].sort((left, right) => {
    const comparison = left.timestamp.localeCompare(right.timestamp);
    return sortOrder.value === "newest" ? -comparison : comparison;
  });
});

function toggleSort() {
  sortOrder.value = sortOrder.value === "newest" ? "oldest" : "newest";
}
</script>

<template>
  <section class="activity-panel" :aria-label="label">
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
          <th><button type="button" @click="toggleSort">Time ({{ sortOrder }})</button></th>
          <th>Observation</th>
          <th>Severity</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="observation in visibleObservations" :key="observation.id">
          <td>{{ observation.timestamp }}</td>
          <td>{{ observation.text }}</td>
          <td><Tag :value="observation.severity" :severity="observation.severity === 'critical' ? 'danger' : observation.severity === 'warning' ? 'warn' : 'info'" /></td>
        </tr>
        <tr v-if="visibleObservations.length === 0"><td colspan="3">No observations match this filter.</td></tr>
      </tbody>
    </table>
  </section>
</template>