<script setup>
defineProps({
  attributes: { type: Array, default: () => [] },
  label: { type: String, default: "Selected attributes" },
});
</script>

<template>
  <section class="attributes-grid" :aria-label="label">
    <article v-for="attribute in attributes" :key="attribute.label" class="attribute-card">
      <span>{{ attribute.label }}</span>
      <strong>{{ attribute.value }}</strong>
    </article>
    <p v-if="attributes.length === 0">No attributes are available.</p>
  </section>
</template>