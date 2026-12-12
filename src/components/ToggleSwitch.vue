<script setup lang="ts">
/** An on/off switch: a checkbox underneath, so it is a form control to
 *  assistive tech and the keyboard, drawn as a track and a knob. */
defineProps<{
  label?: string
  disabled?: boolean
  /** Hide the visible label but keep it for screen readers. */
  hideLabel?: boolean
}>()

const model = defineModel<boolean>({ required: true })
</script>

<template>
  <label class="switch">
    <input v-model="model" type="checkbox" role="switch" :disabled="disabled" :aria-checked="model" />
    <span class="switchTrack" aria-hidden="true"></span>
    <span v-if="label" :class="{ srOnly: hideLabel }">{{ label }}</span>
    <slot />
  </label>
</template>
