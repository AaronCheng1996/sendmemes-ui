<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { displays, isBuiltinDisplay, RENDERER_ID } from '../utils/displays'

/**
 * Picks how sendmemes-web shows an album: one of the bot's built-in displays,
 * or the id of a renderer a viewer plugin registers. The model is the value
 * the bot stores ('' is auto); `valid` is false while a renderer id is
 * missing or malformed.
 */
const props = defineProps<{ id?: string }>()

const model = defineModel<string>({ required: true })
const valid = defineModel<boolean>('valid', { default: true })

// A sentinel no display can equal: the bot lower-cases ids and forbids NUL.
const PLUGIN = '\u0000plugin'

const choice = ref(isBuiltinDisplay(model.value) ? model.value : PLUGIN)
const pluginId = ref(isBuiltinDisplay(model.value) ? '' : model.value)

const current = computed(() => (choice.value === PLUGIN ? pluginId.value.trim().toLowerCase() : choice.value))
const idValid = computed(() => choice.value !== PLUGIN || RENDERER_ID.test(current.value))

watch(model, (v) => {
  if (v === current.value) return
  if (isBuiltinDisplay(v)) {
    choice.value = v
  } else {
    choice.value = PLUGIN
    pluginId.value = v
  }
})

watch(
  [current, idValid],
  ([v, ok]) => {
    valid.value = ok
    if (ok) model.value = v
  },
  { immediate: true },
)

const help = computed(() =>
  choice.value === PLUGIN
    ? 'A renderer a viewer plugin registers. A viewer without it falls back to the send mode’s default.'
    : (displays().find((d) => d.value === choice.value)?.help ?? ''),
)
</script>

<template>
  <div class="displayPicker">
    <select :id="props.id" v-model="choice" class="selectCompact" aria-label="Viewer display">
      <option v-for="d in displays()" :key="d.value" :value="d.value">{{ d.label }}</option>
      <option :value="PLUGIN">Plugin renderer…</option>
    </select>
    <input
      v-if="choice === PLUGIN"
      v-model="pluginId"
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
