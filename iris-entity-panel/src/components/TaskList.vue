<script setup>
defineProps({
  tasks: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  error: { type: String, default: "" },
});
</script>

<template>
  <section class="activity-panel" aria-label="Workflow tasks">
    <div v-if="loading" class="loading-card" role="status">Loading workflow tasks…</div>
    <p v-else-if="error" role="alert">{{ error }}</p>
    <ul v-else-if="tasks.length" class="task-list">
      <li v-for="task in tasks" :key="task.id" class="attribute-card">
        <strong>{{ task.title }}</strong>
        <span>{{ task.status }} · {{ task.owner }}</span>
        <span>Due {{ task.due }}</span>
      </li>
    </ul>
    <p v-else>No workflow tasks are available for this entity.</p>
  </section>
</template>