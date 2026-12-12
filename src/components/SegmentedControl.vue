<script setup lang="ts" generic="T extends string | number">
/** A small radio group drawn as joined buttons. Arrow keys move between options
 *  because the inputs underneath are real radios sharing a name. */
defineProps<{
  options: { value: T; label: string; title?: string }[]
  /** Accessible name of the group. */
  label: string
  disabled?: boolean
}>()

const model = defineModel<T>({ required: true })
const name = `seg-${Math.random().toString(36).slice(2, 9)}`
</script>

<template>
  <div class="segmented" role="radiogroup" :aria-label="label">
    <label v-for="o in options" :key="String(o.value)" :class="{ checked: model === o.value }" :title="o.title">
      <input v-model="model" type="radio" :name="name" :value="o.value" :disabled="disabled" />
      {{ o.label }}
    </label>
  </div>
</template>
