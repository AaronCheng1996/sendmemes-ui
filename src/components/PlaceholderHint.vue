<script setup lang="ts">
import { computed } from 'vue'

import { useToast } from '../composables/useToast'
import { placeholderGroups, PLACEHOLDER_HELP } from '../utils/placeholders'

/**
 * Lists the caption placeholders that actually expand in a given context.
 *
 * The bot leaves an out-of-context placeholder verbatim rather than rendering it
 * as 0, so this list has to stay honest per trigger type: a wrong entry here
 * shows up as literal `{text}` in Discord instead of a plausible wrong number.
 *
 * Each token is a button: with an `insert` listener it goes into the field the
 * editor last focused, otherwise it is copied to the clipboard.
 */
const props = defineProps<{
  /** Delivery-rule trigger type. Omit for the app-wide defaults, which apply everywhere. */
  trigger?: string
  /** The parent handles @insert (puts the token at the cursor). */
  insertable?: boolean
}>()

const emit = defineEmits<{ (e: 'insert', token: string): void }>()
const { pushToast } = useToast()

const groups = computed(() => placeholderGroups(props.trigger))

async function pick(token: string) {
  if (props.insertable) {
    emit('insert', token)
    return
  }
  try {
    await navigator.clipboard.writeText(token)
    pushToast(`Copied ${token}`, 'success', 1600)
  } catch {
    pushToast(`Could not copy ${token}`, 'error')
  }
}
</script>

<template>
  <div class="placeholderHint">
    <div v-for="g in groups" :key="g.label" class="phGroup">
      <span class="phLabel">{{ g.label }}</span>
      <span class="phTokens">
        <button
          v-for="t in g.tokens"
          :key="t"
          type="button"
          class="phToken"
          :title="`${PLACEHOLDER_HELP[t] ?? ''}${PLACEHOLDER_HELP[t] ? ' — ' : ''}click to ${insertable ? 'insert' : 'copy'}`"
          @mousedown.prevent
          @click="pick(t)"
        >{{ t }}</button>
      </span>
    </div>
    <p class="phNote">
      <template v-if="trigger === 'digest'">
        List placeholders expand to several lines, so they read best in the body.
      </template>
      <template v-else>
        <code>{shown}</code> is how many files this message carries; <code>{album_total}</code> is how many the album holds.
      </template>
      Anything unrecognised is left as-is so you can spot it in the post. Test sends are prefixed with <code>[TEST]</code>.
    </p>
  </div>
</template>

<style scoped>
.placeholderHint {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  font-size: var(--fs-xs);
  color: var(--text-muted);
  font-weight: 400;
}

.phGroup {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--sp-1) var(--sp-3);
}

.phLabel {
  min-width: 8rem;
}

.phTokens {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1);
}

.phToken {
  padding: 0 var(--sp-2);
  border-radius: var(--radius-xs);
  border-color: var(--border-subtle);
  background: var(--surface-alt);
  color: var(--text-soft);
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  line-height: 1.6;
}

.phToken:hover:not(:disabled) {
  color: var(--text-strong);
  border-color: var(--accent-border);
}

.phNote {
  margin: var(--sp-1) 0 0;
  line-height: 1.5;
}
</style>
