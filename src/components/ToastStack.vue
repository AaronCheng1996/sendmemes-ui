<script setup lang="ts">
import { useToast } from '../composables/useToast'

const { toasts, removeToast } = useToast()
</script>

<template>
  <!-- Polite for confirmations, assertive for errors: a failed save should
       interrupt a screen reader, a successful one should not. -->
  <aside class="toastStack" aria-label="Notifications">
    <article
      v-for="t in toasts"
      :key="t.id"
      class="toast"
      :class="`toast-${t.kind}`"
      :role="t.kind === 'error' ? 'alert' : 'status'"
    >
      <span>{{ t.text }}</span>
      <button type="button" class="toastClose" aria-label="Dismiss" @click="removeToast(t.id)">×</button>
    </article>
  </aside>
</template>
