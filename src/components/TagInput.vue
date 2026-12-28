<script setup lang="ts">
/** A list of tags edited as chips: type a tag and press Enter or a comma to
 *  add it, × or Backspace in an empty field to take one away. Tags compare
 *  with case ignored, as the bot compares them, so a repeat is not added. */
import { computed, ref } from 'vue'

const props = withDefaults(
  defineProps<{
    /** Tags offered while typing, such as every tag the library uses. */
    suggestions?: string[]
    placeholder?: string
    /** Accessible name of the text field. */
    label?: string
    disabled?: boolean
    /** Drawn after the editable chips, read-only: the automatic tags. */
    locked?: string[]
    lockedTitle?: string
  }>(),
  { suggestions: () => [], placeholder: 'Add a tag…', label: 'Tags', locked: () => [], lockedTitle: '' },
)

const model = defineModel<string[]>({ required: true })
const text = ref('')
const listId = `tags-${Math.random().toString(36).slice(2, 9)}`

/** The bot's limits: a tag is at most 50 characters and holds no comma. */
const MAX_TAG = 50

function clean(t: string): string {
  return t.split(/\s+/).filter(Boolean).join(' ')
}

function has(list: string[], t: string): boolean {
  const l = t.toLowerCase()
  return list.some((x) => x.toLowerCase() === l)
}

const offered = computed(() => props.suggestions.filter((s) => !has(model.value, s)))

function add(raw: string) {
  const next = [...model.value]
  for (const part of raw.split(',')) {
    const t = clean(part).slice(0, MAX_TAG)
    if (t && !has(next, t)) next.push(t)
  }
  if (next.length !== model.value.length) model.value = next
}

function remove(i: number) {
  const next = [...model.value]
  next.splice(i, 1)
  model.value = next
}

function commit() {
  if (!text.value.trim()) return
  add(text.value)
  text.value = ''
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault()
    commit()
  } else if (e.key === 'Backspace' && !text.value && model.value.length) {
    remove(model.value.length - 1)
  }
}

function onInput() {
  // A pasted list, or a comma typed on a keyboard that sends no keydown for it.
  if (text.value.includes(',')) commit()
}
</script>

<template>
  <div class="tagInput" :class="{ disabled }">
    <span v-for="(t, i) in model" :key="t.toLowerCase()" class="tagChip">
      {{ t }}
      <button v-if="!disabled" type="button" class="tagRemove" :aria-label="`Remove tag ${t}`" @click="remove(i)">×</button>
    </span>
    <span v-for="t in locked" :key="`locked-${t.toLowerCase()}`" class="tagChip tagLocked" :title="lockedTitle">{{ t }}</span>
    <input
      v-if="!disabled"
      v-model="text"
      class="tagText"
      :list="offered.length ? listId : undefined"
      :placeholder="model.length ? '' : placeholder"
      :aria-label="label"
      maxlength="200"
      @keydown="onKeydown"
      @input="onInput"
      @blur="commit"
    />
    <datalist v-if="offered.length" :id="listId">
      <option v-for="s in offered" :key="s" :value="s" />
    </datalist>
  </div>
</template>

<style scoped>
.tagInput {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-1);
  min-height: 2.25rem;
  padding: var(--sp-1) var(--sp-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
}

.tagInput:focus-within {
  border-color: var(--accent-border);
}

.tagInput.disabled {
  opacity: 0.7;
}

.tagChip {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  padding: var(--sp-0) var(--sp-3);
  border: 1px solid var(--accent-border);
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: var(--fs-xs);
  font-weight: 400;
}

.tagLocked {
  border-style: dashed;
  border-color: var(--border-strong);
  background: transparent;
  color: var(--text-muted);
}

.tagRemove {
  padding: 0;
  border: none;
  background: none;
  color: inherit;
  font-size: var(--fs-sm);
  line-height: 1;
  cursor: pointer;
}

.tagText {
  flex: 1;
  min-width: 8rem;
  padding: var(--sp-1);
  border: none;
  background: transparent;
  color: var(--text);
  font-size: var(--fs-sm);
}

.tagText:focus {
  outline: none;
}
</style>
