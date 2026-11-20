<script setup lang="ts">
import { onActivated, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'

import { api } from '../api'
import type { AlbumSort, ViewerAlbum } from '../api/types'
import AlbumCard from '../components/AlbumCard.vue'
import VIcon from '../components/VIcon.vue'
import { useSentinel } from '../composables/useSentinel'
import { prefs, useFavorites } from '../composables/usePrefs'
import { describeError } from '../errors'

const PAGE = 30

const SORTS: { key: AlbumSort; label: string }[] = [
  { key: 'recent', label: 'Recent' },
  { key: 'popular', label: 'Popular' },
  { key: 'name', label: 'A–Z' },
  { key: 'size', label: 'Largest' },
]

const router = useRouter()
const { isFavorite } = useFavorites()

const albums = ref<ViewerAlbum[]>([])
const total = ref(0)
const loading = ref(false)
const error = ref('')
const query = ref('')
const searchOpen = ref(false)
const searchInput = ref<HTMLInputElement | null>(null)
let generation = 0

async function load(reset: boolean) {
  if (loading.value && !reset) return
  if (!reset && albums.value.length >= total.value && total.value > 0) return
  const gen = reset ? ++generation : generation
  loading.value = true
  error.value = ''
  try {
    const page = await api.listAlbums({
      sort: prefs.sort.value,
      q: query.value.trim() || undefined,
      offset: reset ? 0 : albums.value.length,
      limit: PAGE,
    })
    if (gen !== generation) return // a newer search superseded this one
    albums.value = reset ? page.items : [...albums.value, ...page.items]
    total.value = page.total
  } catch (err) {
    if (gen === generation) error.value = describeError(err)
  } finally {
    if (gen === generation) {
      loading.value = false
      recheck()
    }
  }
}

const { recheck } = useSentinel('sentinel', () => {
  if (!error.value && albums.value.length < total.value) void load(false)
})

let debounce: number | undefined
watch(query, () => {
  window.clearTimeout(debounce)
  debounce = window.setTimeout(() => void load(true), 300)
})
watch(prefs.sort, () => void load(true))

function openSearch() {
  searchOpen.value = true
  requestAnimationFrame(() => searchInput.value?.focus())
}

function closeSearch() {
  searchOpen.value = false
  if (query.value) query.value = ''
}

const shuffling = ref(false)
async function surprise() {
  shuffling.value = true
  try {
    const id = await api.randomAlbum()
    await router.push(`/album/${id}`)
  } catch (err) {
    error.value = describeError(err)
  } finally {
    shuffling.value = false
  }
}

onMounted(() => void load(true))

// Coming back from an album: a cheap refresh of the first page would reorder
// the grid under the restored scroll position, so only re-arm paging.
onActivated(() => recheck())
</script>

<template>
  <div class="v-page">
    <header class="v-topbar">
      <template v-if="!searchOpen">
        <h1 class="v-topbar__title">
          Library
          <span v-if="total" class="count">{{ total }}</span>
        </h1>
        <button class="v-iconbtn" aria-label="Random album" :disabled="shuffling" @click="surprise">
          <VIcon name="shuffle" />
        </button>
        <button class="v-iconbtn" aria-label="Search" @click="openSearch"><VIcon name="search" /></button>
      </template>
      <template v-else>
        <label class="search">
          <VIcon name="search" :size="18" />
          <input
            ref="searchInput"
            v-model="query"
            type="search"
            placeholder="Search albums"
            enterkeyhint="search"
            autocomplete="off"
            @keydown.esc="closeSearch"
          />
        </label>
        <button class="cancel" @click="closeSearch">Cancel</button>
      </template>
    </header>

    <div class="chips" role="tablist" aria-label="Sort">
      <button
        v-for="s in SORTS"
        :key="s.key"
        class="chip"
        :class="{ 'chip--on': prefs.sort.value === s.key }"
        role="tab"
        :aria-selected="prefs.sort.value === s.key"
        @click="prefs.sort.value = s.key"
      >
        {{ s.label }}
      </button>
    </div>

    <div v-if="albums.length" class="grid">
      <AlbumCard v-for="a in albums" :key="a.id" :album="a" :favorite="isFavorite(a.id)" />
    </div>

    <div v-else-if="loading" class="grid" aria-hidden="true">
      <div v-for="n in 8" :key="n" class="ghost v-skeleton" />
    </div>

    <div v-if="error" class="v-state">
      <div class="v-state__title">Could not load the library</div>
      <div>{{ error }}</div>
      <button class="v-btn" @click="load(albums.length === 0)"><VIcon name="refresh" :size="18" /> Retry</button>
    </div>
    <div v-else-if="!loading && !albums.length" class="v-state">
      <div class="v-state__title">{{ query ? 'No albums match' : 'No albums yet' }}</div>
      <div>{{ query ? `Nothing is called “${query}”.` : 'Albums appear here after the bot syncs your media.' }}</div>
    </div>

    <div ref="sentinel" class="sentinel">
      <span v-if="loading && albums.length" class="v-spinner" />
    </div>
  </div>
</template>

<style scoped>
.count {
  margin-left: var(--sp-2);
  font-size: var(--fs-sm);
  font-weight: 500;
  color: var(--v-text-muted);
}

.search {
  flex: 1;
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  height: 38px;
  margin-left: var(--sp-2);
  padding: 0 var(--sp-4);
  border-radius: var(--radius-pill);
  background: var(--v-surface-2);
  color: var(--v-text-muted);
}

.search input {
  flex: 1;
  min-width: 0;
  border: 0;
  outline: 0;
  background: none;
  color: var(--v-text);
  font-size: var(--fs-lg);
}

.cancel {
  padding: 0 var(--sp-4);
  min-height: var(--tap);
  color: var(--v-accent-text);
  font-weight: 600;
}

.chips {
  display: flex;
  gap: var(--sp-2);
  padding: var(--sp-4) var(--sp-5) var(--sp-3);
  overflow-x: auto;
  scrollbar-width: none;
}

.chip {
  flex: none;
  height: 34px;
  padding: 0 var(--sp-6);
  border-radius: var(--radius-pill);
  background: var(--v-surface-2);
  color: var(--v-text-soft);
  font-size: var(--fs-md);
  font-weight: 600;
  transition:
    background var(--t-fast),
    color var(--t-fast);
}

.chip--on {
  background: var(--v-accent-soft);
  color: var(--v-accent-text);
}

.grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--card-gap);
  padding: var(--sp-2) var(--sp-5);
}

@media (min-width: 600px) {
  .grid {
    grid-template-columns: repeat(3, 1fr);
  }
}

@media (min-width: 860px) {
  .grid {
    grid-template-columns: repeat(4, 1fr);
  }
}

.ghost {
  aspect-ratio: 4 / 5;
  border-radius: var(--radius-md);
}

.sentinel {
  display: grid;
  place-items: center;
  min-height: 64px;
}
</style>
