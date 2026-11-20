<script setup lang="ts">
import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { api } from '../api'
import type { ViewerMedia } from '../api/types'
import VIcon from '../components/VIcon.vue'
import { prefs, useFavorites } from '../composables/usePrefs'
import { describeError } from '../errors'
import { isGif } from '../format'

/*
 * Shuffle: one random file per screen from across the whole library, swiped
 * vertically. This is the browsing mode Discord cannot offer at all — a
 * channel only ever holds what the scheduler happened to post.
 */

const PAGE = 12

const router = useRouter()
const { isFavorite, toggle } = useFavorites()

const items = ref<ViewerMedia[]>([])
const active = ref(0)
const loading = ref(false)
const error = ref('')
const scroller = ref<HTMLElement | null>(null)
const burst = ref<number | null>(null)
let observer: IntersectionObserver | null = null

async function more() {
  if (loading.value) return
  loading.value = true
  error.value = ''
  try {
    const next = await api.feed(PAGE)
    // A random draw can repeat; skip what is already in the strip.
    const seen = new Set(items.value.map((m) => m.id))
    items.value = [...items.value, ...next.filter((m) => !seen.has(m.id))]
    await nextTick()
    observeSlides()
  } catch (err) {
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

async function reshuffle() {
  items.value = []
  active.value = 0
  scroller.value?.scrollTo({ top: 0 })
  await more()
}

function observeSlides() {
  if (!scroller.value) return
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) active.value = Number((e.target as HTMLElement).dataset.index)
      }
    },
    { root: scroller.value, threshold: 0.6 },
  )
  scroller.value.querySelectorAll<HTMLElement>('.slide').forEach((el) => observer!.observe(el))
}

watch(active, (i) => {
  if (i >= items.value.length - 4) void more()
  syncVideos()
})

function syncVideos() {
  scroller.value?.querySelectorAll<HTMLVideoElement>('video').forEach((v) => {
    const idx = Number(v.dataset.index)
    v.muted = prefs.feedMuted.value
    if (idx === active.value) void v.play().catch(() => {})
    else v.pause()
  })
}

watch(prefs.feedMuted, syncVideos)

/** Thumbnails until a slide is close, so scrolling past twenty GIFs costs twenty stills. */
function srcFor(m: ViewerMedia, i: number): string {
  if (!m.url) return m.thumb_url
  if (!prefs.feedDataSaver.value) return m.url
  return Math.abs(i - active.value) <= 1 ? m.url : m.thumb_url
}

// Double-tap a picture to save its album, the gesture everyone already knows.
let lastTap = 0
function onTap(m: ViewerMedia, i: number) {
  const now = Date.now()
  if (now - lastTap < 300 && m.album_id) {
    if (!isFavorite(m.album_id)) void toggle(m.album_id)
    burst.value = i
    window.setTimeout(() => (burst.value = null), 700)
    lastTap = 0
    return
  }
  lastTap = now
}

function openAlbum(m: ViewerMedia) {
  if (m.album_id) void router.push(`/album/${m.album_id}`)
}

onMounted(() => void more())
// Kept alive behind other tabs: stop playback there, resume on return.
onDeactivated(() => scroller.value?.querySelectorAll('video').forEach((v) => v.pause()))
onActivated(syncVideos)
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
  <div class="feed">
    <div ref="scroller" class="feed__scroller">
      <section v-for="(m, i) in items" :key="m.id" class="slide" :data-index="i">
        <video
          v-if="m.kind === 'video' && m.url"
          class="slide__media"
          :data-index="i"
          :src="Math.abs(i - active) <= 1 ? m.url : undefined"
          :poster="m.thumb_url"
          playsinline
          loop
          :muted="prefs.feedMuted.value"
          preload="metadata"
          @click="prefs.feedMuted.value = !prefs.feedMuted.value"
        />
        <img
          v-else
          class="slide__media"
          :src="srcFor(m, i)"
          :alt="m.name"
          decoding="async"
          draggable="false"
          @click="onTap(m, i)"
        />

        <Transition name="burst">
          <div v-if="burst === i" class="slide__burst"><VIcon name="heart" :size="96" filled /></div>
        </Transition>

        <div class="slide__info">
          <button class="slide__album" @click="openAlbum(m)">
            <VIcon name="album" :size="16" />
            <span>{{ m.album_name }}</span>
          </button>
          <div class="slide__name">
            <span v-if="isGif(m.name)" class="slide__tag">GIF</span>
            <span v-if="m.kind === 'video'" class="slide__tag">VIDEO</span>
            {{ m.name }}
          </div>
        </div>

        <div class="slide__rail">
          <button
            v-if="m.album_id"
            class="rail-btn"
            :class="{ 'rail-btn--on': isFavorite(m.album_id) }"
            :aria-label="isFavorite(m.album_id) ? 'Remove album from saved' : 'Save album'"
            @click="toggle(m.album_id)"
          >
            <VIcon name="heart" :size="28" :filled="isFavorite(m.album_id)" />
          </button>
          <button class="rail-btn" aria-label="Open album" @click="openAlbum(m)">
            <VIcon name="external" :size="26" />
          </button>
          <button
            v-if="m.kind === 'video'"
            class="rail-btn"
            :aria-label="prefs.feedMuted.value ? 'Unmute' : 'Mute'"
            @click="prefs.feedMuted.value = !prefs.feedMuted.value"
          >
            <VIcon :name="prefs.feedMuted.value ? 'mute' : 'volume'" :size="26" />
          </button>
        </div>
      </section>

      <section v-if="error || (loading && !items.length)" class="slide slide--state">
        <span v-if="loading" class="v-spinner" />
        <template v-else>
          <div class="v-state__title">Could not shuffle</div>
          <div>{{ error }}</div>
          <button class="v-btn" @click="more"><VIcon name="refresh" :size="18" /> Retry</button>
        </template>
      </section>
    </div>

    <button class="feed__reshuffle" aria-label="Reshuffle" @click="reshuffle"><VIcon name="refresh" /></button>
  </div>
</template>

<style scoped>
/* The feed ends where the tab bar begins, so no picture is ever drawn under it. */
.feed {
  position: fixed;
  inset: 0 0 calc(var(--tabbar-h) + var(--safe-bottom));
  background: var(--v-media-bg);
  color: var(--v-text-on-media);
}

.feed__scroller {
  height: 100%;
  overflow-y: auto;
  scroll-snap-type: y mandatory;
  overscroll-behavior: contain;
  scrollbar-width: none;
}

.feed__scroller::-webkit-scrollbar {
  display: none;
}

.slide {
  position: relative;
  height: 100%;
  scroll-snap-align: start;
  scroll-snap-stop: always;
  display: grid;
  place-items: center;
  overflow: hidden;
}

.slide--state {
  align-content: center;
  gap: var(--sp-4);
  text-align: center;
  padding: var(--sp-8);
}

.slide__media {
  width: 100%;
  height: 100%;
  object-fit: contain;
  user-select: none;
  -webkit-user-drag: none;
}

.slide__burst {
  position: absolute;
  color: var(--v-like);
  pointer-events: none;
  filter: var(--v-icon-shadow);
}

.burst-enter-active {
  animation: burst 0.7s var(--ease);
}

.burst-leave-active {
  transition: opacity var(--t-fast);
}

.burst-leave-to {
  opacity: 0;
}

@keyframes burst {
  0% {
    transform: scale(0.3);
    opacity: 0;
  }
  30% {
    transform: scale(1.15);
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}

.slide__info {
  position: absolute;
  left: 0;
  right: 72px;
  bottom: 0;
  padding: var(--sp-8) var(--sp-6) var(--sp-6);
  background: var(--v-scrim);
  display: grid;
  gap: var(--sp-1);
  pointer-events: none;
}

.slide__album {
  justify-self: start;
  display: inline-flex;
  align-items: center;
  gap: var(--sp-2);
  max-width: 100%;
  font-weight: 700;
  font-size: var(--fs-lg);
  pointer-events: auto;
  text-shadow: var(--v-text-shadow);
}

.slide__album span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.slide__name {
  font-size: var(--fs-sm);
  opacity: 0.8;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.slide__tag {
  padding: 0 var(--sp-1);
  margin-right: var(--sp-1);
  border: 1px solid currentColor;
  border-radius: 4px;
  font-size: var(--fs-xs);
  font-weight: 700;
}

.slide__rail {
  position: absolute;
  right: var(--sp-3);
  bottom: var(--sp-6);
  display: grid;
  gap: var(--sp-4);
}

.rail-btn {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 50%;
  background: var(--v-chrome-bg);
  border: 1px solid var(--v-border-strong);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  transition:
    transform var(--t-fast) var(--ease),
    color var(--t-fast);
}

.rail-btn:active {
  transform: scale(0.9);
}

.rail-btn--on {
  color: var(--v-like);
}

.feed__reshuffle {
  position: absolute;
  top: calc(var(--safe-top) + var(--sp-3));
  right: var(--sp-3);
  display: grid;
  place-items: center;
  width: var(--tap);
  height: var(--tap);
  border-radius: 50%;
  background: var(--v-chrome-bg);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
}
</style>
