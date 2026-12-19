<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { useConfirm } from '../composables/useConfirm'
import { useToast } from '../composables/useToast'
import { errorMessage, listAnnotationKinds, resetAnnotations } from '../services/adminApi'
import type { AnnotationKindStatus } from '../types/admin'
import { formatAbsolute, formatRelative } from '../utils/time'

/**
 * The annotation workers' progress, a row per kind: what they have done,
 * what failed, and what they gave up on. A kind appears once its first
 * result is saved; workers are run outside the bot.
 */
const { pushToast } = useToast()
const { confirm } = useConfirm()

const kinds = ref<AnnotationKindStatus[] | null>(null)
const maxAttempts = ref(3)
const failed = ref('')
const busy = ref('')

async function load() {
  try {
    const out = await listAnnotationKinds()
    kinds.value = out.items
    maxAttempts.value = out.max_attempts
    failed.value = ''
  } catch (e) {
    failed.value = errorMessage(e)
  }
}

onMounted(load)

async function reset(kind: string, scope: 'failed' | 'all') {
  if (scope === 'all') {
    const ok = await confirm({
      title: `Start “${kind}” over?`,
      message: 'Every result of this kind is dropped, and its workers go over every file again.',
      confirmLabel: 'Start over',
      danger: true,
    })
    if (!ok) return
  }
  busy.value = kind
  try {
    const { reset: n } = await resetAnnotations(kind, scope)
    pushToast(`${n} ${kind} result${n === 1 ? '' : 's'} cleared`, 'success')
    await load()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">Annotations</h2>
      <p class="panelDesc">
        What annotation workers have found on files: tags, scores, anything a worker reports through
        <code>/v1/annotations/&lt;kind&gt;</code> with an <code>annotations:work</code> key. Their text is searchable on
        the viewer site. A failed file is offered again up to {{ maxAttempts }} times.
      </p>
    </div>

    <p v-if="failed" class="fieldError">{{ failed }}</p>
    <p v-else-if="kinds === null" class="muted">Loading…</p>
    <p v-else-if="!kinds.length" class="muted">No worker has reported yet.</p>
    <table v-else class="annotationTable">
      <thead>
        <tr>
          <th>Kind</th>
          <th>Done</th>
          <th>Failed</th>
          <th>Given up</th>
          <th>Last result</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="k in kinds" :key="k.kind">
          <td class="mono">{{ k.kind }}</td>
          <td>{{ k.done }}</td>
          <td>{{ k.failed }}</td>
          <td>{{ k.given_up }}</td>
          <td>
            <span v-if="k.updated_at" :title="formatAbsolute(k.updated_at)">{{ formatRelative(k.updated_at) }}</span>
          </td>
          <td class="rowActions">
            <button type="button" class="btnCompact" :disabled="busy === k.kind || !k.failed" @click="reset(k.kind, 'failed')">Retry failed</button>
            <button type="button" class="btnCompact btnGhost" :disabled="busy === k.kind" @click="reset(k.kind, 'all')">Start over</button>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<style scoped>
.annotationTable {
  width: 100%;
}

.rowActions {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-2);
  white-space: nowrap;
}
</style>
