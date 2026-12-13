<script setup lang="ts">
/**
 * The bar a table shows while rows are selected: how many, what can be done to
 * them (the default slot), and a way out. It sticks to the bottom of the
 * window, so the actions stay in reach while the table scrolls.
 */
defineProps<{
  count: number
  /** What is selected, singular and plural: ['album', 'albums']. */
  noun: [string, string]
  /** Rows selected on other pages, mentioned so they are not a surprise. */
  offPage?: number
}>()

defineEmits<{ (e: 'clear'): void }>()
</script>

<template>
  <div class="batchBar" role="region" :aria-label="`${count} ${count === 1 ? noun[0] : noun[1]} selected`">
    <span class="batchCount">
      <strong>{{ count }}</strong> {{ count === 1 ? noun[0] : noun[1] }} selected
      <span v-if="offPage" class="batchOffPage">({{ offPage }} on other pages)</span>
    </span>
    <div class="batchActions">
      <slot />
    </div>
    <button type="button" class="btnCompact batchClear" @click="$emit('clear')">Clear</button>
  </div>
</template>

<style scoped>
.batchBar {
  position: sticky;
  bottom: var(--sp-4);
  z-index: 5;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-3) var(--sp-5);
  margin: var(--sp-4) 0;
  padding: var(--sp-3) var(--sp-3) var(--sp-3) var(--sp-6);
  border: 1px solid var(--accent-border);
  border-radius: var(--radius-md);
  background: var(--surface-solid);
  box-shadow: var(--shadow-float);
}

.batchCount {
  color: var(--text-soft);
  font-size: var(--fs-md);
  white-space: nowrap;
}

.batchCount strong {
  color: var(--text-strong);
  font-variant-numeric: tabular-nums;
}

.batchOffPage {
  margin-left: var(--sp-1);
  color: var(--text-muted);
  font-size: var(--fs-sm);
}

.batchActions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3);
  flex: 1 1 auto;
}

.batchClear {
  margin-left: auto;
}
</style>
