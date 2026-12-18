<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { loadOptions, setOptions, useOptions } from '../composables/useOptions'
import { useToast } from '../composables/useToast'
import { errorMessage, patchOptions } from '../services/adminApi'

/**
 * How a sync reads the library's folders: which folders merge their
 * subfolders into one album, and which files besides pictures and videos it
 * keeps with their album (album.json by default).
 */
const { pushToast } = useToast()
const options = useOptions()

const DEFAULT_SIDECARS = ['album.json']

const mergeText = ref('')
const sidecarText = ref('')
const busy = ref(false)

function lines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
}

function reset() {
  mergeText.value = (options.value.album_merge_paths ?? []).join('\n')
  sidecarText.value = (options.value.sidecar_files ?? DEFAULT_SIDECARS).join('\n')
}

onMounted(async () => {
  await loadOptions(true)
  reset()
})

const mergeError = computed(() => {
  for (const p of lines(mergeText.value)) {
    const segs = p.split('/').filter(Boolean)
    if (segs.length < 2) return `“${p}” is the library root, or no path. Name a folder below it, root included.`
    if (p.length > 500) return `“${p}” is too long.`
  }
  return lines(mergeText.value).length > 100 ? 'At most 100 folders.' : ''
})

const sidecarError = computed(() => {
  const ps = lines(sidecarText.value)
  for (const p of ps) {
    if (p.includes('/')) return `“${p}” is a path. A pattern matches a file name only.`
    if (p.length > 100) return `“${p}” is too long.`
  }
  return ps.length > 20 ? 'At most 20 patterns.' : ''
})

const canSave = computed(() => !busy.value && !mergeError.value && !sidecarError.value)

async function save() {
  if (!canSave.value) return
  busy.value = true
  try {
    const o = await patchOptions({
      album_merge_paths: lines(mergeText.value),
      sidecar_files: lines(sidecarText.value),
    })
    setOptions(o)
    reset()
    pushToast('Saved. The next sync follows it.', 'success')
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">Folders and sidecar files</h2>
      <p class="panelDesc">How a sync reads the library. Both take effect at the next sync.</p>
    </div>

    <label class="layoutField">
      Merged folders, one per line
      <textarea v-model="mergeText" rows="4" class="mono" spellcheck="false" placeholder="Media/Comics/Series"></textarea>
      <span v-if="mergeError" class="fieldError">{{ mergeError }}</span>
      <span v-else class="fieldHint">
        Every folder below one of these belongs to its album, as a comic kept as a folder per chapter would. Files are
        named after their subfolder (“Ch1 - 001.jpg”), so the album reads chapter by chapter. Spell paths as rule
        filters do, root included; case is ignored. The subfolders' own albums are then flagged missing.
      </span>
    </label>

    <label class="layoutField">
      Sidecar files, one pattern per line
      <textarea v-model="sidecarText" rows="3" class="mono" spellcheck="false" placeholder="album.json"></textarea>
      <span v-if="sidecarError" class="fieldError">{{ sidecarError }}</span>
      <span v-else class="fieldHint">
        Files kept with their album besides pictures and videos, for the viewer's plugins: file name patterns such as
        <code>album.json</code> or <code>*.txt</code>, case ignored. Text up to 64 KiB is kept. An album.json also sets
        its album's display and attributes whenever it changes. Empty keeps none.
      </span>
    </label>

    <div class="row">
      <button type="button" class="btnCompact btnPrimary" :disabled="!canSave" @click="save">{{ busy ? 'Saving…' : 'Save' }}</button>
      <button type="button" class="btnCompact" :disabled="busy" @click="reset">Revert</button>
    </div>
  </section>
</template>

<style scoped>
.layoutField {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  margin-bottom: var(--sp-4);
}

.layoutField textarea {
  width: 100%;
}
</style>
