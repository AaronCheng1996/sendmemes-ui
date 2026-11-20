<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { api } from '../api'
import type { ViewerAlbumDetail } from '../api/types'
import MediaViewer from '../components/MediaViewer.vue'
import VIcon from '../components/VIcon.vue'
import { prefs, useFavorites } from '../composables/usePrefs'
import { describeError } from '../errors'
import { ago, bytes, isComic, isGif } from '../format'

const route = useRoute()
const router = useRouter()
const { isFavorite, toggle } = useFavorites()

const album = ref<ViewerAlbumDetail | null>(null)
const loading = ref(true)
const error = ref('')
/** Comics open in the vertical reader; everything else in the grid. */
const layout = ref<'grid' | 'reader'>('grid')
const heartPop = ref(false)

const id = computed(() => Number(route.params.id))
const videos = computed(() => album.value?.media.filter((m) => m.kind === 'video').length ?? 0)

async function load() {
  loading.value = true
  error.value = ''
  try {
    const a = await api.getAlbum(id.value)
    album.value = a
    layout.value = isComic(a.mode) ? 'reader' : 'grid'
  } catch (err) {
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

watch(id, () => void load(), { immediate: true })

// The lightbox lives in the URL (?i=3) so the phone's back gesture closes it
// instead of leaving the album.
const viewerIndex = computed(() => {
  const raw = route.query.i
  const n = typeof raw === 'string' ? Number(raw) : NaN
  const max = (album.value?.media.length ?? 0) - 1
  return Number.isInteger(n) && n >= 0 && n <= max ? n : -1
})

function open(i: number) {
  void router.push({ query: { ...route.query, i: String(i) } })
}

function setIndex(i: number) {
  void router.replace({ query: { ...route.query, i: String(i) } })
}

function closeViewer() {
  const { i: _i, ...rest } = route.query
  void _i
  // Opened from this page: step back so history stays clean. Deep-linked
  // straight into the viewer: there is nothing behind it to step back to.
  if (window.history.state?.back) router.back()
  else void router.replace({ query: rest })
}

async function heart() {
  if (!album.value) return
  const nowFav = await toggle(album.value.id)
  if (nowFav) {
    heartPop.value = true
    window.setTimeout(() => (heartPop.value = false), 400)
  }
}

function goBack() {
  if (window.history.state?.back) router.back()
  else void router.push('/')
}

const nextLoading = ref(false)
async function nextRandom() {
  nextLoading.value = true
  try {
    let next = await api.randomAlbum()
    if (next === id.value) next = await api.randomAlbum()
    await router.replace(`/album/${next}`)
    window.scrollTo({ top: 0 })
  } catch (err) {
    error.value = describeError(err)
  } finally {
    nextLoading.value = false
  }
}

const gridStyle = computed(() => ({ gridTemplateColumns: `repeat(${prefs.gridColumns.value}, 1fr)` }))
</script>

<template>
  <div class="v-page album">
    <header class="v-topbar">
      <button class="v-iconbtn" aria-label="Back" @click="goBack"><VIcon name="back" /></button>
      <div class="v-topbar__title">{{ album?.name ?? '' }}</div>
      <button
        v-if="album"
        class="v-iconbtn"
        :aria-label="layout === 'grid' ? 'Read as a strip' : 'Show as a grid'"
        @click="layout = layout === 'grid' ? 'reader' : 'grid'"
      >
        <VIcon :name="layout === 'grid' ? 'reader' : 'grid'" />
      </button>
      <button
        v-if="album"
        class="v-iconbtn heart"
        :class="{ 'heart--on': isFavorite(album.id), 'heart--pop': heartPop }"
        :aria-label="isFavorite(album.id) ? 'Remove from saved' : 'Save album'"
        :aria-pressed="isFavorite(album.id)"
        @click="heart"
      >
        <VIcon name="heart" :filled="isFavorite(album.id)" />
      </button>
    </header>

    <div v-if="loading && !album" class="v-state"><span class="v-spinner" /></div>

    <div v-else-if="error && !album" class="v-state">
      <div class="v-state__title">Could not open this album</div>
      <div>{{ error }}</div>
      <button class="v-btn" @click="load"><VIcon name="refresh" :size="18" /> Retry</button>
    </div>

    <template v-else-if="album">
      <section class="head">
        <h1 class="head__name">{{ album.name }}</h1>
        <div class="head__meta">
          <span>{{ album.media_count }} items</span>
          <span v-if="videos">· {{ videos }} video{{ videos > 1 ? 's' : '' }}</span>
          <span v-if="album.updated_at">· updated {{ ago(album.updated_at) }}</span>
          <span v-if="album.likes">· ♥ {{ album.likes }}</span>
        </div>
        <div v-if="album.path" class="head__path">{{ album.path }}</div>
      </section>

      <div v-if="!album.media.length" class="v-state">
        <div class="v-state__title">This album is empty</div>
      </div>

      <div v-else-if="layout === 'grid'" class="grid" :style="gridStyle">
        <button
          v-for="(m, i) in album.media"
          :key="m.id"
          class="cell"
          :aria-label="`Open ${m.name}`"
          @click="open(i)"
        >
          <img :src="m.thumb_url" alt="" loading="lazy" decoding="async" />
          <span v-if="m.kind === 'video'" class="cell__badge"><VIcon name="play" :size="12" filled /> {{ bytes(m.size) }}</span>
          <span v-else-if="isGif(m.name)" class="cell__badge">GIF</span>
        </button>
      </div>

      <div v-else class="reader">
        <template v-for="(m, i) in album.media" :key="m.id">
          <video
            v-if="m.kind === 'video' && m.url"
            class="reader__item"
            :src="m.url"
            :poster="m.thumb_url"
            controls
            playsinline
            preload="none"
          />
          <img
            v-else
            class="reader__item"
            :src="m.kind === 'video' ? m.thumb_url : m.url"
            :alt="m.name"
            loading="lazy"
            decoding="async"
            @click="open(i)"
          />
        </template>
      </div>

      <div class="end">
        <button class="v-btn" :disabled="nextLoading" @click="nextRandom">
          <VIcon name="shuffle" :size="18" /> Another random album
        </button>
      </div>
    </template>

    <MediaViewer
      v-if="album && viewerIndex >= 0"
      :items="album.media"
      :index="viewerIndex"
      :title="album.name"
      @update:index="setIndex"
      @close="closeViewer"
    />
  </div>
</template>

<style scoped>
.album {
  padding-bottom: calc(var(--safe-bottom) + var(--sp-6));
}

.heart {
  transition:
    color var(--t-fast),
    transform var(--t-fast) var(--ease);
}

.heart--on {
  color: var(--v-like);
}

.heart--pop {
  transform: scale(1.25);
}

.head {
  padding: var(--sp-6) var(--sp-6) var(--sp-5);
}

.head__name {
  margin: 0;
  font-size: var(--fs-xl);
  line-height: 1.2;
  font-weight: 750;
  overflow-wrap: anywhere;
}

.head__meta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1);
  margin-top: var(--sp-2);
  color: var(--v-text-muted);
  font-size: var(--fs-sm);
}

.head__path {
  margin-top: var(--sp-1);
  color: var(--v-text-muted);
  font-size: var(--fs-xs);
  font-family: ui-monospace, monospace;
  overflow-wrap: anywhere;
}

.grid {
  display: grid;
  gap: var(--grid-gap);
}

.cell {
  position: relative;
  aspect-ratio: 1;
  overflow: hidden;
  background: var(--v-placeholder);
}

.cell img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.cell:active img {
  opacity: 0.75;
}

.cell__badge {
  position: absolute;
  right: var(--sp-1);
  bottom: var(--sp-1);
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 1px var(--sp-2);
  border-radius: var(--radius-pill);
  background: var(--v-badge-bg);
  color: var(--v-text-on-media);
  font-size: var(--fs-xs);
  font-weight: 700;
}

.reader {
  display: grid;
  gap: var(--grid-gap);
  max-width: 720px;
  margin: 0 auto;
}

.reader__item {
  width: 100%;
  height: auto;
  min-height: 200px;
  background: var(--v-placeholder);
}

.end {
  display: grid;
  place-items: center;
  padding: var(--sp-8) var(--sp-6);
}
</style>
