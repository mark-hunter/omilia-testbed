<script setup>
import Tag from "primevue/tag";

defineProps({
  status: { type: Object, default: () => ({}) },
});

function severityFor(value) {
  if (value === "danger" || value === "critical") return "danger";
  if (value === "warning") return "warn";
  if (value === "success") return "success";
  return "info";
}
</script>

<template>
  <Tag :value="status.label || 'Unknown'" :severity="severityFor(status.severity)" />
</template>