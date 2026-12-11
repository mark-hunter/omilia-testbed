<script setup>
import StatusIndicator from "./StatusIndicator.vue";

defineProps({
  entity: { type: Object, required: true },
  compact: { type: Boolean, default: false },
});
</script>

<template>
  <section class="identity-card" :class="{ 'identity-card-compact': compact }" aria-label="Entity identity">
    <div class="identity-copy">
      <p class="eyebrow">{{ entity.type }} · {{ entity.scope }}</p>
      <h2>{{ entity.name }}</h2>
      <code v-if="!compact">{{ entity.identity }}</code>
    </div>
    <StatusIndicator :status="entity.status" />
  </section>
</template>