<script setup lang="ts">
import { computed } from 'vue'

import { useNow } from '../composables/useNow'
import { formatAbsolute, formatRelative } from '../utils/time'

/**
 * A timestamp shown as "3 hours ago", with the exact time on hover and in the
 * machine-readable datetime attribute. Re-renders on a shared 30 s clock.
 */
const props = defineProps<{
  value?: string | null
  /** Shown when there is no value. */
  empty?: string
}>()

const now = useNow()
const valid = computed(() => Boolean(props.value) && !Number.isNaN(new Date(props.value as string).getTime()))
</script>

<template>
  <time v-if="valid" class="relTime" :datetime="value as string" :title="formatAbsolute(value as string)">{{
    formatRelative(value as string, now)
  }}</time>
  <span v-else class="relTime">{{ empty ?? '—' }}</span>
</template>

<style scoped>
.relTime {
  white-space: nowrap;
}

time.relTime {
  cursor: help;
  text-decoration: underline dotted var(--text-faint);
  text-underline-offset: 0.2em;
}
</style>
