<script setup>
import { computed, ref, watch } from "vue";

const props = defineProps({
  activities: { type: Array, default: () => [] },
});

const selectedId = ref(props.activities[0]?.id || null);
const selectedIndex = computed(() => props.activities.findIndex(({ id }) => id === selectedId.value));
const selectedActivity = computed(() => selectedIndex.value < 0 ? null : props.activities[selectedIndex.value]);

watch(() => props.activities, (activities, previous = []) => {
  if (activities.some(({ id }) => id === selectedId.value)) return;
  const previousIndex = previous.findIndex(({ id }) => id === selectedId.value);
  const nextIndex = activities.length ? Math.min(Math.max(previousIndex, 0), activities.length - 1) : -1;
  selectedId.value = nextIndex >= 0 ? activities[nextIndex].id : null;
});

function move(offset) {
  const nextIndex = selectedIndex.value + offset;
  if (nextIndex >= 0 && nextIndex < props.activities.length) selectedId.value = props.activities[nextIndex].id;
}

function select(index) {
  if (index >= 0 && index < props.activities.length) selectedId.value = props.activities[index].id;
}
</script>

<template>
  <section
    class="activity-card-stack"
    aria-label="Activity card stack"
    tabindex="0"
    @keydown.left.prevent="move(-1)"
    @keydown.right.prevent="move(1)"
  >
    <div v-if="activities.length === 0" class="activity-card-empty" role="status">
      No related activities are available.
    </div>
    <template v-else>
      <header class="activity-stack-header">
        <span>Rotary activity file</span>
        <span aria-live="polite">{{ selectedIndex + 1 }} of {{ activities.length }}</span>
      </header>
      <article v-if="selectedActivity" class="activity-stack-card" :aria-label="`Activity ${selectedIndex + 1}: ${selectedActivity.title}`">
        <p class="eyebrow">{{ selectedActivity.id }} · {{ selectedActivity.when }}</p>
        <h3>{{ selectedActivity.title }}</h3>
        <p>{{ selectedActivity.summary }}</p>
        <strong>{{ selectedActivity.status }}</strong>
      </article>
      <nav class="activity-stack-controls" aria-label="Activity card navigation">
        <button type="button" aria-label="Previous activity" :disabled="selectedIndex <= 0" @click="move(-1)">‹ Previous</button>
        <div class="activity-stack-index" aria-label="Select activity">
          <button
            v-for="(activity, index) in activities"
            :key="activity.id"
            type="button"
            :aria-label="`Select activity ${index + 1}: ${activity.title}`"
            :aria-current="index === selectedIndex ? 'true' : undefined"
            @click="select(index)"
          >{{ index + 1 }}</button>
        </div>
        <button type="button" aria-label="Next activity" :disabled="selectedIndex >= activities.length - 1" @click="move(1)">Next ›</button>
      </nav>
    </template>
  </section>
</template>