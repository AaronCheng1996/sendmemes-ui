<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { AttributeSchema as Schema } from '../types/admin'

/**
 * A form for an album's attributes, built from the JSON Schema kept in
 * Settings → Viewer extensions. It understands the parts of a schema that
 * make a form: each top-level property's type (string, number, integer,
 * boolean, an array of strings), enum, title, description and required.
 * Anything else gets a small JSON box of its own.
 *
 * The model is the whole attributes object. Keys the schema does not
 * describe are kept as they are, and a field left empty removes its key.
 */
type Kind = 'enum' | 'boolean' | 'number' | 'integer' | 'string' | 'tags' | 'choices' | 'json'

const props = defineProps<{ schema: Schema }>()
const model = defineModel<Record<string, unknown>>({ required: true })
const valid = defineModel<boolean>('valid', { default: true })

function typeOf(s: Schema): string | undefined {
  const types = Array.isArray(s.type) ? s.type.filter((t) => t !== 'null') : [s.type]
  return types.length === 1 ? types[0] : undefined
}

function kindOf(s: Schema): Kind {
  if (Array.isArray(s.enum) && s.enum.length) return 'enum'
  const t = typeOf(s)
  if (t === 'boolean' || t === 'number' || t === 'integer' || t === 'string') return t
  if (t === 'array' && s.items) {
    if (Array.isArray(s.items.enum) && s.items.enum.length) return 'choices'
    if (typeOf(s.items) === 'string') return 'tags'
  }
  return 'json'
}

const fields = computed(() => {
  const required = new Set(props.schema.required ?? [])
  return Object.entries(props.schema.properties ?? {}).map(([key, s]) => ({
    key,
    schema: s,
    kind: kindOf(s),
    label: s.title || key,
    help: s.description ?? '',
    required: required.has(key),
  }))
})

/** What each field's input holds, as text. Numbers and JSON are parsed on
 *  change, so a half-typed value is not lost. */
const drafts = ref<Record<string, string>>({})
const errors = ref<Record<string, string>>({})

function draftOf(kind: Kind, v: unknown): string {
  if (v === undefined || v === null) return ''
  switch (kind) {
    case 'tags':
      return Array.isArray(v) ? v.join(', ') : ''
    case 'json':
      return JSON.stringify(v, null, 2)
    case 'enum':
    case 'boolean':
      return JSON.stringify(v)
    default:
      return String(v)
  }
}

/** The last value this form set, as JSON, to tell its own changes from
 *  others: the parent may hand back an equal copy rather than the object. */
let emitted = ''

// The model is the truth: a change from outside (another album, the JSON
// editor, a new schema) resets the inputs. The form's own changes leave
// them, so a field still showing an error keeps what was typed.
watch(
  [model, fields],
  ([m], [, oldFields]) => {
    if (JSON.stringify(m) === emitted && fields.value === oldFields) return
    const next: Record<string, string> = {}
    for (const f of fields.value) next[f.key] = draftOf(f.kind, model.value[f.key])
    drafts.value = next
    errors.value = {}
  },
  { immediate: true },
)

/** Reads a field's text back into a value; undefined unsets the key. */
function parse(kind: Kind, text: string): { value: unknown } | { error: string } {
  const t = text.trim()
  if (t === '') return { value: undefined }
  switch (kind) {
    case 'enum':
    case 'boolean':
      return { value: JSON.parse(t) }
    case 'number':
    case 'integer': {
      const n = Number(t)
      if (!Number.isFinite(n)) return { error: 'Not a number.' }
      if (kind === 'integer' && !Number.isInteger(n)) return { error: 'A whole number.' }
      return { value: n }
    }
    case 'tags':
      return { value: t.split(',').map((s) => s.trim()).filter(Boolean) }
    case 'json':
      try {
        return { value: JSON.parse(t) }
      } catch {
        return { error: 'Not valid JSON.' }
      }
    default:
      return { value: text }
  }
}

function commit(key: string, kind: Kind) {
  const parsed = parse(kind, drafts.value[key] ?? '')
  if ('error' in parsed) {
    errors.value = { ...errors.value, [key]: parsed.error }
    return
  }
  const rest = { ...errors.value }
  delete rest[key]
  errors.value = rest
  const next = { ...model.value }
  if (parsed.value === undefined) delete next[key]
  else next[key] = parsed.value
  set(next)
}

function set(next: Record<string, unknown>) {
  emitted = JSON.stringify(next)
  model.value = next
}

function toggleChoice(key: string, option: unknown, on: boolean) {
  const current = Array.isArray(model.value[key]) ? (model.value[key] as unknown[]) : []
  const list = on ? [...current, option] : current.filter((x) => JSON.stringify(x) !== JSON.stringify(option))
  const next = { ...model.value }
  if (list.length) next[key] = list
  else delete next[key]
  set(next)
}

function chosen(key: string, option: unknown): boolean {
  const current = model.value[key]
  return Array.isArray(current) && current.some((x) => JSON.stringify(x) === JSON.stringify(option))
}

const missing = computed(() => fields.value.filter((f) => f.required && model.value[f.key] === undefined).map((f) => f.key))

watch(
  [errors, missing],
  () => {
    valid.value = Object.keys(errors.value).length === 0 && missing.value.length === 0
  },
  { immediate: true },
)

const label = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v))
</script>

<template>
  <div class="attrsForm">
    <div v-for="f in fields" :key="f.key" class="attrsField">
      <label :for="`attr-${f.key}`" class="attrsLabel">
        {{ f.label }}<span v-if="f.required" class="attrsRequired" title="Required"> *</span>
        <span v-if="f.label !== f.key" class="mono attrsKey">{{ f.key }}</span>
      </label>

      <select v-if="f.kind === 'enum'" :id="`attr-${f.key}`" v-model="drafts[f.key]" class="selectCompact" @change="commit(f.key, f.kind)">
        <option value="">(not set)</option>
        <option v-for="o in f.schema.enum" :key="JSON.stringify(o)" :value="JSON.stringify(o)">{{ label(o) }}</option>
      </select>

      <select v-else-if="f.kind === 'boolean'" :id="`attr-${f.key}`" v-model="drafts[f.key]" class="selectCompact" @change="commit(f.key, f.kind)">
        <option value="">(not set)</option>
        <option value="true">Yes</option>
        <option value="false">No</option>
      </select>

      <input
        v-else-if="f.kind === 'number' || f.kind === 'integer'"
        :id="`attr-${f.key}`"
        v-model="drafts[f.key]"
        inputmode="decimal"
        autocomplete="off"
        @change="commit(f.key, f.kind)"
      />

      <input
        v-else-if="f.kind === 'string' || f.kind === 'tags'"
        :id="`attr-${f.key}`"
        v-model="drafts[f.key]"
        autocomplete="off"
        :placeholder="f.kind === 'tags' ? 'one, two, three' : ''"
        @change="commit(f.key, f.kind)"
      />

      <div v-else-if="f.kind === 'choices'" :id="`attr-${f.key}`" class="attrsChoices">
        <label v-for="o in f.schema.items?.enum" :key="JSON.stringify(o)" class="attrsChoice">
          <input type="checkbox" :checked="chosen(f.key, o)" @change="toggleChoice(f.key, o, ($event.target as HTMLInputElement).checked)" />
          {{ label(o) }}
        </label>
      </div>

      <textarea v-else :id="`attr-${f.key}`" v-model="drafts[f.key]" rows="3" class="mono attrsJSON" @change="commit(f.key, f.kind)"></textarea>

      <span v-if="errors[f.key]" class="fieldError">{{ errors[f.key] }}</span>
      <span v-else-if="f.required && model[f.key] === undefined" class="fieldError">Required.</span>
      <span v-else-if="f.help" class="fieldHint">{{ f.help }}</span>
    </div>
  </div>
</template>

<style scoped>
.attrsForm {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.attrsField {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}

.attrsLabel {
  font-size: var(--fs-md);
}

.attrsRequired {
  color: var(--danger-text);
}

.attrsKey {
  margin-left: var(--sp-2);
  color: var(--text-muted);
  font-size: var(--fs-xs);
}

.attrsChoices {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2) var(--sp-4);
}

.attrsChoice {
  display: flex;
  gap: var(--sp-2);
  align-items: center;
  font-size: var(--fs-md);
}

.attrsJSON {
  width: 100%;
}
</style>
