<script setup lang="ts">
import { onMounted, ref } from 'vue'

import { errorMessage, listAlbumFiles } from '../services/adminApi'
import type { AlbumFile } from '../types/admin'
import { formatBytes } from '../utils/format'
import { formatAbsolute, formatRelative } from '../utils/time'

/** An album's sidecar files, read-only: they come from its folder. */
const props = defineProps<{ albumId: number }>()

const files = ref<AlbumFile[] | null>(null)
const failed = ref('')
const open = ref<string | null>(null)

onMounted(async () => {
  try {
    files.value = await listAlbumFiles(props.albumId)
  } catch (e) {
    failed.value = errorMessage(e)
  }
})

function toggle(name: string) {
  open.value = open.value === name ? null : name
}
</script>

<template>
  <div class="modalField">
    <span>Sidecar files</span>
    <span v-if="failed" class="fieldError">{{ failed }}</span>
    <span v-else-if="files === null" class="fieldHint">Loading…</span>
    <span v-else-if="!files.length" class="fieldHint">None. Files such as album.json in the album's folder are listed here after a sync.</span>
    <ul v-else class="fileList">
      <li v-for="f in files" :key="f.name">
        <div class="fileRow">
          <span class="mono fileName">{{ f.name }}</span>
          <span class="fieldHint">{{ formatBytes(f.size) }}</span>
          <span class="fieldHint" :title="formatAbsolute(f.updated_at)">{{ formatRelative(f.updated_at) }}</span>
          <button v-if="f.has_content" type="button" class="btnCompact btnGhost" @click="toggle(f.name)">
            {{ open === f.name ? 'Hide' : 'Show' }}
          </button>
        </div>
        <span v-if="f.error" class="fieldError">{{ f.error }}</span>
        <pre v-if="open === f.name && f.content !== undefined" class="mono fileContent">{{ f.content }}</pre>
      </li>
    </ul>
    <span class="fieldHint">Read-only: they come from the album's folder. An album.json sets the display and attributes above whenever it changes.</span>
  </div>
</template>

<style scoped>
.fileList {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.fileRow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3);
}

.fileName {
  overflow-wrap: anywhere;
}

.fileContent {
  max-height: 240px;
  margin: var(--sp-2) 0 0;
  padding: var(--sp-3);
  overflow: auto;
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
  font-size: var(--fs-sm);
  white-space: pre-wrap;
}
</style>
