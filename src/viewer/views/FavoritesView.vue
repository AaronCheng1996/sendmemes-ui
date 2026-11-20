<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'

import { api } from '../api'
import type { ViewerAlbum } from '../api/types'
import AlbumCard from '../components/AlbumCard.vue'
import VIcon from '../components/VIcon.vue'
import { useFavorites } from '../composables/usePrefs'
import { describeError } from '../errors'

const { favorites } = useFavorites()

const albums = ref<ViewerAlbum[]>([])
const loading = ref(false)
const error = ref('')

async function load() {
  const ids = favorites.value
  if (!ids.length) {
    albums.value = []
    return
  }
  loading.value = true
  error.value = ''
  try {
    const page = await api.listAlbums({ ids, limit: ids.length })
    const byId = new Map(page.items.map((a) => [a.id, a]))
    // Most recently saved first, whatever order the server listed them in.
    albums.value = ids.map((id) => byId.get(id)).filter((a): a is ViewerAlbum => !!a)
  } catch (err) {
    error.value = describeError(err)
  } finally {
    loading.value = false
  }
}

onMounted(load)
watch(favorites, load)
</script>

<template>
  <div class="v-page">
    <header class="v-topbar">
      <h1 class="v-topbar__title">Saved</h1>
    </header>

    <div v-if="albums.length" class="grid">
      <AlbumCard v-for="a in albums" :key="a.id" :album="a" favorite />
    </div>
    <div v-else-if="loading" class="v-state"><span class="v-spinner" /></div>
    <div v-else-if="error" class="v-state">
      <div class="v-state__title">Could not load saved albums</div>
      <div>{{ error }}</div>
      <button class="v-btn" @click="load"><VIcon name="refresh" :size="18" /> Retry</button>
    </div>
    <div v-else class="v-state">
      <VIcon name="heart" :size="40" />
      <div class="v-state__title">Nothing saved yet</div>
      <div>Tap ♥ on an album, or double-tap a picture in Shuffle, to keep it here.</div>
    </div>
  </div>
</template>

<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--card-gap);
  padding: var(--sp-5);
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
</style>
