<script setup lang="ts">
/**
 * Loading, empty, error and "this bot is too old" — the four ways a panel can
 * have nothing to show, said the same way everywhere.
 */
withDefaults(
  defineProps<{
    kind: 'loading' | 'empty' | 'error' | 'unsupported'
    title?: string
    message?: string
    compact?: boolean
  }>(),
  { title: undefined, message: undefined, compact: false },
)

defineEmits<{ (e: 'retry'): void }>()
</script>

<template>
  <div
    class="state"
    :class="{ stateCompact: compact, stateError: kind === 'error', stateUnsupported: kind === 'unsupported' }"
    :role="kind === 'error' ? 'alert' : undefined"
    :aria-busy="kind === 'loading' || undefined"
  >
    <span v-if="kind === 'loading'" class="btnSpinner" aria-hidden="true"></span>
    <svg v-else-if="kind === 'empty'" class="stateIcon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7l2-3h12l2 3v12H4z" />
      <path d="M4 7h16M9 11h6" />
    </svg>
    <svg v-else-if="kind === 'error'" class="stateIcon" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6M12 16.5v.5" />
    </svg>
    <svg v-else class="stateIcon" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 3l9 16H3z" />
      <path d="M12 10v4M12 17v.5" />
    </svg>
    <p v-if="title" class="stateTitle">{{ title }}</p>
    <p v-if="message || $slots.default" class="stateMessage">
      <slot>{{ message }}</slot>
    </p>
    <button v-if="kind === 'error'" type="button" class="btnCompact" @click="$emit('retry')">Try again</button>
  </div>
</template>
