<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'

/**
 * A dialog over the page. Escape and a click on the backdrop close it; focus
 * moves into it on open and back to whatever had it on close. On a phone it
 * becomes a bottom sheet (see .modalPanel in style.css).
 */
const props = defineProps<{
  open: boolean
  title: string
  wide?: boolean
  /** Keep Escape/backdrop from closing it (e.g. while saving). */
  persistent?: boolean
  /** role="alertdialog" for confirmations. */
  alert?: boolean
}>()

const emit = defineEmits<{ (e: 'close'): void }>()

const panel = ref<HTMLElement | null>(null)
const titleId = `dlg-${Math.random().toString(36).slice(2, 9)}`
let returnFocus: HTMLElement | null = null

function requestClose() {
  if (!props.persistent) emit('close')
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.stopPropagation()
    requestClose()
    return
  }
  if (e.key !== 'Tab' || !panel.value) return
  // Keep Tab inside the dialog.
  const focusable = [...panel.value.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
    (el) => !el.hasAttribute('disabled'),
  )
  if (!focusable.length) return
  const first = focusable[0]
  const last = focusable[focusable.length - 1]
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

watch(
  () => props.open,
  async (open) => {
    if (open) {
      returnFocus = document.activeElement as HTMLElement | null
      await nextTick()
      const target =
        panel.value?.querySelector<HTMLElement>('[autofocus]') ??
        panel.value?.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select') ??
        panel.value?.querySelector<HTMLElement>('.modalActions button:last-child')
      target?.focus()
    } else {
      returnFocus?.focus?.()
      returnFocus = null
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => returnFocus?.focus?.())
</script>

<template>
  <Teleport to="body">
    <div v-if="open" class="modalBackdrop" @click.self="requestClose" @keydown="onKey">
      <div
        ref="panel"
        class="modalPanel"
        :class="{ modalPanelWide: wide }"
        :role="alert ? 'alertdialog' : 'dialog'"
        aria-modal="true"
        :aria-labelledby="titleId"
      >
        <h2 :id="titleId" class="modalTitle">{{ title }}</h2>
        <slot />
        <div v-if="$slots.actions" class="modalActions">
          <slot name="actions" />
        </div>
      </div>
    </div>
  </Teleport>
</template>
