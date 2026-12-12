<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'

export type MenuItem = {
  label: string
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  title?: string
  /** Draw a separator above this item. */
  separated?: boolean
}

/**
 * A "⋯" button that opens a short list of secondary actions. Keeps table rows
 * to one or two visible buttons; the rest live here. Rendered at <body> level
 * with fixed positioning so a scrolling table cannot clip it.
 */
const props = defineProps<{
  items: MenuItem[]
  /** Accessible name of the button, e.g. "More actions for Vtuber". */
  label: string
}>()

const open = ref(false)
const button = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const style = ref<Record<string, string>>({})

function place() {
  const el = button.value
  if (!el) return
  const r = el.getBoundingClientRect()
  const menuH = menu.value?.offsetHeight ?? 0
  const below = r.bottom + 4 + menuH <= window.innerHeight
  style.value = {
    right: `${Math.max(4, window.innerWidth - r.right)}px`,
    ...(below ? { top: `${r.bottom + 4}px` } : { bottom: `${window.innerHeight - r.top + 4}px` }),
  }
}

async function toggle() {
  if (open.value) return close()
  open.value = true
  place()
  await nextTick()
  place()
  menu.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
  document.addEventListener('pointerdown', onOutside, true)
  window.addEventListener('scroll', close, true)
  window.addEventListener('resize', close)
}

function close() {
  if (!open.value) return
  open.value = false
  document.removeEventListener('pointerdown', onOutside, true)
  window.removeEventListener('scroll', close, true)
  window.removeEventListener('resize', close)
}

function onOutside(e: Event) {
  const t = e.target as Node
  if (menu.value?.contains(t) || button.value?.contains(t)) return
  close()
}

function choose(item: MenuItem) {
  close()
  button.value?.focus()
  item.onSelect()
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    close()
    button.value?.focus()
    return
  }
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
  e.preventDefault()
  const all = [...(menu.value?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])]
  const i = all.indexOf(document.activeElement as HTMLButtonElement)
  const next = e.key === 'ArrowDown' ? (i + 1) % all.length : (i - 1 + all.length) % all.length
  all[next]?.focus()
}

onBeforeUnmount(close)
void props
</script>

<template>
  <span class="menuWrap">
    <button
      ref="button"
      type="button"
      class="btnCompact btnIcon"
      :aria-label="label"
      :title="label"
      aria-haspopup="menu"
      :aria-expanded="open"
      @click.stop="toggle"
    >
      <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="4.5" cy="10" r="1.6" fill="currentColor" /><circle cx="10" cy="10" r="1.6" fill="currentColor" /><circle cx="15.5" cy="10" r="1.6" fill="currentColor" /></svg>
    </button>
    <Teleport to="body">
      <div v-if="open" ref="menu" class="menuList menuFixed" role="menu" :style="style" @keydown="onKey" @click.stop>
        <template v-for="item in items" :key="item.label">
          <div v-if="item.separated" class="menuSep" role="separator"></div>
          <button
            type="button"
            role="menuitem"
            class="menuItem"
            :class="{ danger: item.danger }"
            :disabled="item.disabled"
            :title="item.title"
            @click="choose(item)"
          >
            {{ item.label }}
          </button>
        </template>
      </div>
    </Teleport>
  </span>
</template>

<style scoped>
.menuFixed {
  position: fixed;
  z-index: 90;
}
</style>
