<script setup lang="ts">
import { ref } from 'vue'

import type { ViewerAlbum } from '../api/types'
import { ago, isComic, isNew } from '../format'
import VIcon from './VIcon.vue'

defineProps<{ album: ViewerAlbum; favorite?: boolean }>()

const loaded = ref(false)
const broken = ref(false)
</script>

<template>
  <RouterLink :to="`/album/${album.id}`" class="card">
    <div class="card__cover" :class="{ 'v-skeleton': !loaded && !broken && album.cover_url }">
      <img
        v-if="album.cover_url && !broken"
        :src="album.cover_url"
        :alt="album.name"
        loading="lazy"
        decoding="async"
        :class="{ loaded }"
        @load="loaded = true"
        @error="broken = true"
      />
      <div v-else class="card__empty"><VIcon name="album" :size="32" /></div>

      <div class="card__badges">
        <span v-if="isNew(album.updated_at)" class="badge badge--new">NEW</span>
        <span v-if="isComic(album.mode)" class="badge"><VIcon name="reader" :size="12" />Comic</span>
      </div>
      <span v-if="favorite" class="card__fav"><VIcon name="heart" :size="16" filled /></span>

      <div class="card__scrim">
        <div class="card__name">{{ album.name }}</div>
        <div class="card__meta">
          {{ album.media_count }} · {{ ago(album.updated_at) }}
        </div>
      </div>
    </div>
  </RouterLink>
</template>

<style scoped>
.card {
  display: block;
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--v-placeholder);
  transition: transform var(--t-fast) var(--ease);
}

.card:active {
  transform: scale(0.97);
}

.card__cover {
  position: relative;
  aspect-ratio: 4 / 5;
}

.card__cover img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: opacity var(--t-med);
}

.card__cover img.loaded {
  opacity: 1;
}

.card__empty {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--v-text-muted);
}

.card__badges {
  position: absolute;
  top: var(--sp-3);
  left: var(--sp-3);
  display: flex;
  gap: var(--sp-1);
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: var(--sp-1);
  padding: 2px var(--sp-2);
  border-radius: var(--radius-pill);
  background: var(--v-badge-bg);
  color: var(--v-text-on-media);
  font-size: var(--fs-xs);
  font-weight: 700;
  letter-spacing: 0.02em;
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}

.badge--new {
  color: var(--v-new);
}

.card__fav {
  position: absolute;
  top: var(--sp-3);
  right: var(--sp-3);
  color: var(--v-like);
  filter: var(--v-icon-shadow);
}

.card__scrim {
  position: absolute;
  inset: auto 0 0;
  padding: var(--sp-8) var(--sp-4) var(--sp-4);
  background: var(--v-scrim);
  color: var(--v-text-on-media);
}

.card__name {
  font-weight: 650;
  font-size: var(--fs-md);
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card__meta {
  margin-top: 2px;
  font-size: var(--fs-xs);
  opacity: 0.8;
}
</style>
