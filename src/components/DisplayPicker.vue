<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { displays, pluginDisplays, RENDERER_ID } from '../utils/displays'

/**
 * Picks how sendmemes-web shows an album: one of the bot's built-in displays,
 * a renderer listed in Settings → Viewer extensions, or any other renderer id
 * typed in. The model is the value the bot stores ('' is auto); `valid` is
 * false while a typed id is missing or malformed.
 */
const props = defineProps<{ id?: string }>()

const model = defineModel<string>({ required: true })
const valid = defineModel<boolean>('valid', { default: true })

// A sentinel no display can equal: the bot lower-cases ids and forbids NUL.
const OTHER = '\u0000other'

/** Whether the select can show value as one of its own options. */
function listed(value: string): boolean {
  return [...displays(), ...pluginDisplays()].some((d) => d.value === value)
}

const choice = ref(listed(model.value) ? model.value : OTHER)
const typedId = ref(listed(model.value) ? '' : model.value)

const current = computed(() => (choice.value === OTHER ? typedId.value.trim().toLowerCase() : choice.value))
const idValid = computed(() => choice.value !== OTHER || RENDERER_ID.test(current.value))

watch(model, (v) => {
  if (v === current.value) return
  if (listed(v)) {
    choice.value = v
  } else {
    choice.value = OTHER
    typedId.value = v
  }
})

// The renderer list may arrive after the dialog opened: an id shown as typed
// in that turns out to be listed moves to its option.
watch(pluginDisplays, () => {
  if (choice.value === OTHER && current.value && listed(current.value)) choice.value = current.value
})

watch(
  [current, idValid],
  ([v, ok]) => {
    valid.value = ok
    if (ok) model.value = v
  },
  { immediate: true },
)

const help = computed(() => {
  if (choice.value === OTHER) {
    return 'A renderer a viewer plugin registers. A viewer without it falls back to the send mode’s default.'
  }
  const plugin = pluginDisplays().find((d) => d.value === choice.value)
  if (plugin) return plugin.help || `The plugin renderer “${plugin.value}”.`
  return displays().find((d) => d.value === choice.value)?.help ?? ''
})
</script>

<template>
  <div class="displayPicker">
    <select :id="props.id" v-model="choice" class="selectCompact" aria-label="Viewer display">
      <option v-for="d in displays()" :key="d.value" :value="d.value">{{ d.label }}</option>
      <optgroup v-if="pluginDisplays().length" label="Plugin renderers">
        <option v-for="d in pluginDisplays()" :key="d.value" :value="d.value">{{ d.label }}</option>
      </optgroup>
      <option :value="OTHER">{{ pluginDisplays().length ? 'Other renderer…' : 'Plugin renderer…' }}</option>
    </select>
    <input
      v-if="choice === OTHER"
      v-model="typedId"
      class="pluginId"
      placeholder="renderer-id"
      aria-label="Renderer id"
      :aria-invalid="idValid ? undefined : 'true'"
    />
    <span v-if="!idValid" class="fieldError">Lower-case letters, digits, “.”, “_” and “-”, up to 64.</span>
    <span v-else class="fieldHint">{{ help }}</span>
  </div>
</template>

<style scoped>
.displayPicker {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sp-2);
  width: 100%;
}

.displayPicker > select,
.pluginId {
  width: 100%;
}
</style>
