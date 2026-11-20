<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

import { isDemo } from '../api'
import type { ViewerMedia } from '../api/types'
import { bytes, isGif } from '../format'
import VIcon from './VIcon.vue'

/*
 * Full-screen viewer: swipe sideways to page, swipe down to close, pinch or
 * double-tap to zoom, tap to show/hide the chrome. Only the current slide and
 * its two neighbors are in the DOM, so an album of 500 costs three images.
 *
 * Gestures are hand-rolled on pointer events rather than pulled from a
 * library; touch-action: none hands every touch to us, and the state machine
 * below decides what it meant.
 */

const props = defineProps<{ items: ViewerMedia[]; index: number; title?: string }>()
const emit = defineEmits<{ close: []; 'update:index': [number] }>()

const root = ref<HTMLElement | null>(null)
const chrome = ref(true)
const size = reactive({ w: window.innerWidth, h: window.innerHeight })

// Paging + dismiss drag.
const dragX = ref(0)
const dragY = ref(0)
const animating = ref(false)

// Zoom of the current slide, transform-origin at its centre.
const zoom = reactive({ s: 1, x: 0, y: 0 })
const zoomAnimating = ref(false)

const current = computed(() => props.items[props.index])
const slots = computed(() =>
  [-1, 0, 1]
    .map((offset) => ({ offset, item: props.items[props.index + offset] }))
    .filter((s): s is { offset: number; item: ViewerMedia } => !!s.item),
)

const trackStyle = computed(() => ({
  transform: `translate3d(${dragX.value}px, 0, 0)`,
  transition: animating.value ? 'transform var(--t-med) var(--ease)' : 'none',
}))

const dismissProgress = computed(() => Math.min(1, Math.abs(dragY.value) / (size.h * 0.6)))
const backdropStyle = computed(() => ({
  opacity: String(1 - dismissProgress.value * 0.9),
  transition: animating.value ? 'opacity var(--t-med) var(--ease)' : 'none',
}))

function slideStyle(offset: number) {
  const base = `translate3d(${offset * 100}%, 0, 0)`
  if (offset !== 0) return { transform: base }
  const scale = 1 - dismissProgress.value * 0.25
  return {
    transform: `${base} translate3d(0, ${dragY.value}px, 0) scale(${scale})`,
    transition: animating.value ? 'transform var(--t-med) var(--ease)' : 'none',
  }
}

// The blurred thumbnail under each original is dropped once the original has
// loaded, so a transparent PNG does not show it through.
const loadedIds = reactive(new Set<number>())

const zoomStyle = computed(() => ({
  transform: `translate3d(${zoom.x}px, ${zoom.y}px, 0) scale(${zoom.s})`,
  transition: zoomAnimating.value ? 'transform var(--t-med) var(--ease)' : 'none',
}))

function resetZoom(animate = false) {
  zoomAnimating.value = animate
  zoom.s = 1
  zoom.x = 0
  zoom.y = 0
}

// --- geometry -------------------------------------------------------------

function currentImg(): HTMLImageElement | null {
  return root.value?.querySelector<HTMLImageElement>('.lb__slide--current img.lb__media') ?? null
}

/** How far a zoomed image may pan before its edge leaves the screen edge. */
function panLimits(s: number) {
  const img = currentImg()
  const nw = img?.naturalWidth || size.w
  const nh = img?.naturalHeight || size.h
  const fit = Math.min(size.w / nw, size.h / nh)
  return {
    x: Math.max(0, (nw * fit * s - size.w) / 2),
    y: Math.max(0, (nh * fit * s - size.h) / 2),
  }
}

function clampPan() {
  const lim = panLimits(zoom.s)
  zoom.x = Math.max(-lim.x, Math.min(lim.x, zoom.x))
  zoom.y = Math.max(-lim.y, Math.min(lim.y, zoom.y))
}

/** Zoom to s keeping the screen point (px, py) fixed under the finger. */
function zoomAt(s: number, px: number, py: number, from = { s: zoom.s, x: zoom.x, y: zoom.y }) {
  const cx = px - size.w / 2
  const cy = py - size.h / 2
  const qx = (cx - from.x) / from.s
  const qy = (cy - from.y) / from.s
  zoom.s = s
  zoom.x = cx - s * qx
  zoom.y = cy - s * qy
}

// --- gestures -------------------------------------------------------------

type Mode = 'idle' | 'pending' | 'swipeX' | 'swipeY' | 'pan' | 'pinch'

const pointers = new Map<number, { x: number; y: number }>()
let mode: Mode = 'idle'
let start = { x: 0, y: 0, t: 0 }
let panStart = { x: 0, y: 0 }
let pinchStart = { d: 1, mx: 0, my: 0, s: 1, x: 0, y: 0 }
let lastTap = { t: 0, x: 0, y: 0 }
let tapTimer: number | undefined
let startedOnVideo = false

function dist(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function beginPinch() {
  const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }]
  pinchStart = { d: dist(a, b) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, s: zoom.s, x: zoom.x, y: zoom.y }
  mode = 'pinch'
}

/**
 * A touch on the lower strip of a video belongs to its native controls (the
 * scrubber is a horizontal drag, which would otherwise read as a page swipe).
 */
function inVideoControls(e: PointerEvent): boolean {
  const el = e.target as HTMLElement
  if (el.tagName !== 'VIDEO') return false
  return e.clientY > el.getBoundingClientRect().bottom - 96
}

function onPointerDown(e: PointerEvent) {
  if (animating.value || inVideoControls(e)) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
  root.value?.setPointerCapture(e.pointerId)
  zoomAnimating.value = false

  if (pointers.size === 2 && current.value?.kind === 'image') {
    dragX.value = 0
    dragY.value = 0
    beginPinch()
    return
  }
  if (pointers.size === 1) {
    start = { x: e.clientX, y: e.clientY, t: performance.now() }
    panStart = { x: zoom.x, y: zoom.y }
    startedOnVideo = (e.target as HTMLElement).tagName === 'VIDEO'
    mode = zoom.s > 1.01 ? 'pan' : 'pending'
  }
}

function onPointerMove(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

  if (mode === 'pinch' && pointers.size >= 2) {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }]
    const s = Math.max(0.8, Math.min(6, pinchStart.s * (dist(a, b) / pinchStart.d)))
    // Anchor on where the pinch began, then follow the midpoint so two
    // fingers can pan while they zoom.
    zoomAt(s, pinchStart.mx, pinchStart.my, { s: pinchStart.s, x: pinchStart.x, y: pinchStart.y })
    zoom.x += (a.x + b.x) / 2 - pinchStart.mx
    zoom.y += (a.y + b.y) / 2 - pinchStart.my
    return
  }

  const dx = e.clientX - start.x
  const dy = e.clientY - start.y

  if (mode === 'pan') {
    zoom.x = panStart.x + dx
    zoom.y = panStart.y + dy
    clampPan()
    return
  }
  if (mode === 'pending' && Math.hypot(dx, dy) > 8) {
    mode = Math.abs(dx) > Math.abs(dy) ? 'swipeX' : 'swipeY'
  }
  if (mode === 'swipeX') {
    const atEdge = (dx > 0 && props.index === 0) || (dx < 0 && props.index === props.items.length - 1)
    dragX.value = atEdge ? dx / 3 : dx
  } else if (mode === 'swipeY') {
    dragY.value = dy
  }
}

function onPointerUp(e: PointerEvent) {
  if (!pointers.has(e.pointerId)) return
  pointers.delete(e.pointerId)

  if (mode === 'pinch') {
    if (pointers.size === 1) {
      // One finger lifted: carry on as a pan with the one that is left.
      const [p] = [...pointers.values()] as [{ x: number; y: number }]
      start = { x: p.x, y: p.y, t: performance.now() }
      panStart = { x: zoom.x, y: zoom.y }
      mode = 'pan'
    }
    if (zoom.s < 1.05) resetZoom(true)
    else {
      zoomAnimating.value = true
      clampPan()
    }
    if (pointers.size === 0) mode = 'idle'
    return
  }
  if (pointers.size > 0) return

  const dx = e.clientX - start.x
  const dt = performance.now() - start.t
  const finished = mode
  mode = 'idle'

  if (finished === 'swipeX') {
    const fast = Math.abs(dx) / dt > 0.5
    const dir = dx < 0 ? 1 : -1
    const target = props.index + dir
    if ((Math.abs(dx) > size.w * 0.18 || fast) && target >= 0 && target < props.items.length) {
      page(dir)
    } else {
      settle()
    }
  } else if (finished === 'swipeY') {
    if (Math.abs(dragY.value) > 110) emit('close')
    else settle()
  } else if (finished === 'pending' && !startedOnVideo) {
    onTap(e.clientX, e.clientY)
  }
}

function settle() {
  animating.value = true
  dragX.value = 0
  dragY.value = 0
  window.setTimeout(() => (animating.value = false), 280)
}

/** Animate the track one slide over, then swap the index under it. */
function page(dir: 1 | -1) {
  const target = props.index + dir
  if (target < 0 || target >= props.items.length || animating.value) return
  animating.value = true
  dragX.value = -dir * size.w
  window.setTimeout(() => {
    animating.value = false
    dragX.value = 0
    emit('update:index', target)
  }, 280)
}

function onTap(x: number, y: number) {
  const now = performance.now()
  const isDouble = now - lastTap.t < 300 && dist(lastTap, { x, y }) < 40
  if (isDouble) {
    window.clearTimeout(tapTimer)
    lastTap = { t: 0, x: 0, y: 0 }
    if (current.value?.kind !== 'image') return
    zoomAnimating.value = true
    if (zoom.s > 1.01) resetZoom(true)
    else {
      zoomAt(2.5, x, y)
      clampPan()
    }
    return
  }
  lastTap = { t: now, x, y }
  tapTimer = window.setTimeout(() => (chrome.value = !chrome.value), 300)
}

// --- side effects ---------------------------------------------------------

function preloadNeighbors() {
  for (const d of [1, -1, 2]) {
    const m = props.items[props.index + d]
    if (m?.kind === 'image' && m.url) new Image().src = m.url
  }
}

watch(
  () => props.index,
  async () => {
    resetZoom()
    await nextTick()
    root.value?.querySelectorAll('video').forEach((v) => {
      if (!v.closest('.lb__slide--current')) v.pause()
    })
    preloadNeighbors()
  },
)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
  else if (e.key === 'ArrowRight') page(1)
  else if (e.key === 'ArrowLeft') page(-1)
}

function onResize() {
  size.w = window.innerWidth
  size.h = window.innerHeight
  resetZoom()
}

let prevOverflow = ''
onMounted(() => {
  prevOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'
  window.addEventListener('keydown', onKey)
  window.addEventListener('resize', onResize)
  preloadNeighbors()
})

onBeforeUnmount(() => {
  document.body.style.overflow = prevOverflow
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('resize', onResize)
  window.clearTimeout(tapTimer)
})

// --- actions --------------------------------------------------------------

const busy = ref<'share' | 'save' | null>(null)
const notice = ref('')
let noticeTimer: number | undefined

function flash(msg: string) {
  notice.value = msg
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => (notice.value = ''), 2200)
}

async function fetchFile(m: ViewerMedia): Promise<File> {
  const res = await fetch(m.url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const blob = await res.blob()
  return new File([blob], m.name, { type: blob.type })
}

/**
 * Shares the file itself where the platform allows it, so the picture lands
 * in a chat app as a picture rather than as a link that expires in a day.
 */
async function share() {
  const m = current.value
  if (!m?.url || busy.value) return
  if (isDemo) return flash('Share sends the file itself on the real site')
  busy.value = 'share'
  try {
    const file = await fetchFile(m)
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file] })
    } else if (navigator.share) {
      await navigator.share({ url: m.url, title: m.name })
    } else {
      await navigator.clipboard.writeText(m.url)
      flash('Link copied')
    }
  } catch (err) {
    if ((err as Error).name !== 'AbortError') flash('Could not share this file')
  } finally {
    busy.value = null
  }
}

async function save() {
  const m = current.value
  if (!m?.url || busy.value) return
  if (isDemo) return flash('Save downloads the original on the real site')
  busy.value = 'save'
  try {
    const file = await fetchFile(m)
    const href = URL.createObjectURL(file)
    const a = document.createElement('a')
    a.href = href
    a.download = m.name
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(href), 10_000)
  } catch {
    flash('Download failed')
  } finally {
    busy.value = null
  }
}
</script>

<template>
  <div
    ref="root"
    class="lb"
    role="dialog"
    aria-modal="true"
    :aria-label="title ?? 'Media viewer'"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
  >
    <div class="lb__backdrop" :style="backdropStyle" />

    <div class="lb__track" :style="trackStyle">
      <div
        v-for="slot in slots"
        :key="slot.item.id"
        class="lb__slide"
        :class="{ 'lb__slide--current': slot.offset === 0 }"
        :style="slideStyle(slot.offset)"
      >
        <template v-if="slot.item.kind === 'image'">
          <img
            v-if="!loadedIds.has(slot.item.id)"
            class="lb__thumb"
            :src="slot.item.thumb_url"
            alt=""
            draggable="false"
          />
          <img
            class="lb__media"
            :src="slot.item.url"
            :alt="slot.item.name"
            draggable="false"
            :style="slot.offset === 0 ? zoomStyle : undefined"
            @load="loadedIds.add(slot.item.id)"
          />
        </template>
        <template v-else>
          <video
            v-if="slot.item.url"
            class="lb__media lb__video"
            :src="slot.item.url"
            :poster="slot.item.thumb_url"
            controls
            playsinline
            preload="metadata"
          />
          <div v-else class="lb__novideo">
            <img class="lb__media" :src="slot.item.thumb_url" alt="" draggable="false" />
            <span class="lb__novideo-note"><VIcon name="play" :size="18" filled /> Video playback is not part of the demo</span>
          </div>
        </template>
      </div>
    </div>

    <Transition name="fade">
      <header v-show="chrome" class="lb__top" @pointerdown.stop>
        <button class="v-iconbtn" aria-label="Close" @click="emit('close')"><VIcon name="close" /></button>
        <div class="lb__title">
          <div class="lb__counter">{{ index + 1 }} / {{ items.length }}</div>
          <div v-if="title" class="lb__album">{{ title }}</div>
        </div>
      </header>
    </Transition>

    <Transition name="fade">
      <footer v-show="chrome" class="lb__bottom" @pointerdown.stop>
        <div class="lb__info">
          <span class="lb__name">{{ current?.name }}</span>
          <span class="lb__size">
            <span v-if="current && isGif(current.name)" class="lb__tag">GIF</span>
            {{ bytes(current?.size) }}
          </span>
        </div>
        <div class="lb__actions">
          <button class="v-iconbtn" aria-label="Share" :disabled="!current?.url" @click="share">
            <span v-if="busy === 'share'" class="v-spinner lb__spin" />
            <VIcon v-else name="share" />
          </button>
          <button class="v-iconbtn" aria-label="Save" :disabled="!current?.url" @click="save">
            <span v-if="busy === 'save'" class="v-spinner lb__spin" />
            <VIcon v-else name="download" />
          </button>
        </div>
      </footer>
    </Transition>

    <Transition name="fade">
      <div v-if="notice" class="lb__notice">{{ notice }}</div>
    </Transition>
  </div>
</template>

<style scoped>
.lb {
  position: fixed;
  inset: 0;
  z-index: 100;
  overflow: hidden;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  color: var(--v-text-on-media);
}

.lb__backdrop {
  position: absolute;
  inset: 0;
  background: var(--v-media-bg);
}

.lb__track {
  position: absolute;
  inset: 0;
  will-change: transform;
}

.lb__slide {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}

.lb__slide > *,
.lb__novideo > img {
  grid-area: 1 / 1;
}

.lb__thumb,
.lb__media {
  width: 100%;
  height: 100%;
  object-fit: contain;
  -webkit-user-drag: none;
}

/* The thumbnail sits under the original and shows until it has loaded. */
.lb__thumb {
  filter: blur(6px);
  opacity: 0.6;
}

.lb__media {
  position: relative;
  will-change: transform;
}

.lb__video {
  max-height: calc(100% - var(--safe-top) - var(--safe-bottom));
  background: var(--v-media-bg);
}

.lb__novideo {
  position: relative;
  display: grid;
  place-items: center;
  width: 100%;
  height: 100%;
}

.lb__novideo-note {
  grid-area: 1 / 1;
  align-self: end;
  margin-bottom: calc(var(--sp-8) * 3 + var(--safe-bottom));
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  padding: var(--sp-3) var(--sp-5);
  border-radius: var(--radius-pill);
  background: var(--v-badge-bg);
  font-size: var(--fs-sm);
}

.lb__top,
.lb__bottom {
  position: absolute;
  left: 0;
  right: 0;
  display: flex;
  align-items: center;
  gap: var(--sp-2);
  padding-inline: var(--sp-2);
}

.lb__top {
  top: 0;
  padding-top: var(--safe-top);
  min-height: calc(var(--topbar-h) + var(--safe-top));
  background: var(--v-scrim-top);
}

.lb__bottom {
  bottom: 0;
  padding-bottom: calc(var(--safe-bottom) + var(--sp-2));
  padding-top: var(--sp-8);
  background: var(--v-scrim);
}

.lb__title {
  min-width: 0;
}

.lb__counter {
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}

.lb__album {
  font-size: var(--fs-sm);
  opacity: 0.75;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.lb__info {
  flex: 1;
  min-width: 0;
  display: grid;
  padding-left: var(--sp-3);
}

.lb__name {
  font-size: var(--fs-sm);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.lb__size {
  font-size: var(--fs-xs);
  opacity: 0.7;
}

.lb__tag {
  padding: 0 var(--sp-1);
  border: 1px solid currentColor;
  border-radius: 4px;
  font-weight: 700;
  margin-right: var(--sp-1);
}

.lb__actions {
  display: flex;
}

.lb__actions .v-iconbtn:disabled {
  opacity: 0.35;
}

.lb__spin {
  width: 20px;
  height: 20px;
  border-width: 2px;
}

.lb__notice {
  position: absolute;
  left: 50%;
  bottom: calc(var(--safe-bottom) + 96px);
  transform: translateX(-50%);
  padding: var(--sp-3) var(--sp-6);
  border-radius: var(--radius-pill);
  background: var(--v-badge-bg);
  font-size: var(--fs-sm);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity var(--t-fast);
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
