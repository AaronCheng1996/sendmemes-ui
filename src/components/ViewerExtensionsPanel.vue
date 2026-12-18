<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { loadOptions, setOptions, useOptions } from '../composables/useOptions'
import { useToast } from '../composables/useToast'
import { errorMessage, patchOptions } from '../services/adminApi'
import type { AttributeSchema } from '../types/admin'
import { displays, RENDERER_ID } from '../utils/displays'
import AttributesForm from './AttributesForm.vue'

/**
 * What the album editor knows about the viewer sites' plugins: the renderers
 * they register, offered by name in Viewer display, and a JSON Schema for
 * album attributes, which turns the attributes box into a form. Neither is
 * enforced: an album may still name any renderer and hold any attributes.
 */
const { pushToast } = useToast()
const options = useOptions()

type Row = { value: string; label: string; help: string }

const rows = ref<Row[]>([])
const schemaText = ref('')
const busy = ref(false)
/** What the form preview edits; never saved. */
const sample = ref<Record<string, unknown>>({})

const EXAMPLE: AttributeSchema = {
  type: 'object',
  properties: {
    layout: { title: 'Layout', enum: ['spread', 'strip'], description: 'How the spread plugin lays the pages out.' },
    direction: { title: 'Reading direction', enum: ['ltr', 'rtl'] },
    chapters: { title: 'Chapters', type: 'integer' },
    tags: { title: 'Tags', type: 'array', items: { type: 'string' } },
  },
}

function reset() {
  rows.value = (options.value.viewer_displays ?? []).map((d) => ({ value: d.value, label: d.label, help: d.help }))
  const s = options.value.album_attributes_schema
  schemaText.value = s ? JSON.stringify(s, null, 2) : ''
}

onMounted(async () => {
  await loadOptions(true)
  reset()
})

function rowError(r: Row, i: number): string {
  const v = r.value.trim().toLowerCase()
  if (!v) return 'An id is needed.'
  if (!RENDERER_ID.test(v)) return 'Lower-case letters, digits, “.”, “_” and “-”, up to 64.'
  if (displays().some((d) => d.value === v)) return 'That is a built-in display.'
  if (rows.value.findIndex((x) => x.value.trim().toLowerCase() === v) !== i) return 'Listed twice.'
  return ''
}

const schema = computed<{ value: AttributeSchema | null } | { error: string }>(() => {
  const t = schemaText.value.trim()
  if (!t) return { value: null }
  let parsed: unknown
  try {
    parsed = JSON.parse(t)
  } catch {
    return { error: 'Not valid JSON.' }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: 'A schema is a JSON object.' }
  const s = parsed as AttributeSchema
  if (s.properties !== undefined && (typeof s.properties !== 'object' || s.properties === null || Array.isArray(s.properties))) {
    return { error: '“properties” must be an object, a key per attribute.' }
  }
  return { value: s }
})
const schemaError = computed(() => ('error' in schema.value ? schema.value.error : ''))
const preview = computed(() => ('value' in schema.value && schema.value.value?.properties ? schema.value.value : null))

const canSave = computed(() => !busy.value && !schemaError.value && rows.value.every((r, i) => !rowError(r, i)))

function addRow() {
  rows.value = [...rows.value, { value: '', label: '', help: '' }]
}

function removeRow(i: number) {
  rows.value = rows.value.filter((_, j) => j !== i)
}

async function save() {
  if (!canSave.value || !('value' in schema.value)) return
  busy.value = true
  try {
    const o = await patchOptions({
      viewer_displays: rows.value.map((r) => ({ value: r.value.trim().toLowerCase(), label: r.label.trim(), help: r.help.trim() })),
      album_attributes_schema: schema.value.value, // null clears it
    })
    setOptions(o)
    reset()
    pushToast('Viewer extensions saved', 'success')
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">Viewer extensions</h2>
      <p class="panelDesc">
        What the album editor knows about sendmemes-web's plugins. The renderers listed here are offered by name in an
        album's Viewer display, and an attributes schema turns its Attributes box into a form. Neither is enforced:
        plugins are installed on the viewer site, and an album may still name any renderer.
      </p>
    </div>

    <h3 class="subTitle">Plugin renderers</h3>
    <table v-if="rows.length" class="rendererTable">
      <thead>
        <tr>
          <th>Id</th>
          <th>Label</th>
          <th>Help</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in rows" :key="i">
          <td>
            <input v-model="r.value" class="mono" placeholder="renderer-id" aria-label="Renderer id" :aria-invalid="rowError(r, i) ? 'true' : undefined" />
            <span v-if="rowError(r, i)" class="fieldError">{{ rowError(r, i) }}</span>
          </td>
          <td><input v-model="r.label" maxlength="100" placeholder="As the menu shows it" aria-label="Label" /></td>
          <td><input v-model="r.help" maxlength="300" placeholder="Optional" aria-label="Help" /></td>
          <td class="rowActions"><button type="button" class="btnCompact btnGhost" @click="removeRow(i)">Remove</button></td>
        </tr>
      </tbody>
    </table>
    <p v-else class="muted">None listed. Albums can still name a renderer by typing its id.</p>
    <div class="row">
      <button type="button" class="btnCompact" @click="addRow">Add a renderer</button>
    </div>

    <h3 class="subTitle">Attributes schema</h3>
    <label class="schemaField">
      <textarea v-model="schemaText" rows="10" class="mono" spellcheck="false" placeholder='{"type": "object", "properties": {"layout": {"enum": ["spread"]}}}'></textarea>
      <span v-if="schemaError" class="fieldError">{{ schemaError }}</span>
      <span v-else class="fieldHint">
        A JSON Schema. Each top-level property becomes a field: its type (string, number, integer, boolean, an array of
        strings), enum, title, description and required are understood. Empty: the attributes stay a JSON box.
      </span>
    </label>
    <div class="row">
      <button v-if="!schemaText.trim()" type="button" class="btnCompact" @click="schemaText = JSON.stringify(EXAMPLE, null, 2)">Start from an example</button>
    </div>

    <div v-if="preview" class="schemaPreview">
      <p class="previewTitle">Preview — what the album editor will show</p>
      <AttributesForm v-model="sample" :schema="preview" />
    </div>

    <div class="row saveRow">
      <button type="button" class="btnCompact btnPrimary" :disabled="!canSave" @click="save">{{ busy ? 'Saving…' : 'Save viewer extensions' }}</button>
      <button type="button" class="btnCompact" :disabled="busy" @click="reset">Revert</button>
    </div>
  </section>
</template>

<style scoped>
.subTitle {
  margin: var(--sp-6) 0 var(--sp-3);
  font-size: var(--fs-md);
}

.rendererTable {
  width: 100%;
  margin-bottom: var(--sp-3);
}

.rendererTable input {
  width: 100%;
}

.rendererTable td {
  vertical-align: top;
}

.rowActions {
  text-align: right;
  white-space: nowrap;
}

.schemaField {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  margin-bottom: var(--sp-3);
}

.schemaField textarea {
  width: 100%;
}

.schemaPreview {
  margin-top: var(--sp-4);
  padding: var(--sp-4) var(--sp-5);
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-md);
  background: var(--surface-alt);
}

.previewTitle {
  margin: 0 0 var(--sp-3);
  color: var(--text-label);
  font-size: var(--fs-sm);
}

.saveRow {
  margin-top: var(--sp-6);
}
</style>
