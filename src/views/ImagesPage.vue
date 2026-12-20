<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { ExtPage, Image } from '../types/admin'
import { createImage, deleteImage, errorMessage, listImages, resetImageTextFor, updateImage } from '../services/adminApi'
import { useAsyncTask } from '../composables/useAsyncTask'
import { useToast } from '../composables/useToast'
import { usePageSize } from '../composables/usePageSize'
import { usePreviewSize } from '../composables/usePreviewSize'
import BatchBar from '../components/BatchBar.vue'
import ImageTextEditor from '../components/ImageTextEditor.vue'
import Pagination from '../components/Pagination.vue'
import ThumbPreview from '../components/ThumbPreview.vue'
import { useConfirm } from '../composables/useConfirm'
import { loadAlbumPages, pagesForAlbum } from '../composables/useExtPages'
import { formatAbsolute } from '../utils/time'

const route = useRoute()
const router = useRouter()
const { pushToast } = useToast()
const { busy, runTask } = useAsyncTask()
const { confirm } = useConfirm()
const images = ref<Image[]>([])
const total = ref(0)
const offset = ref(0)
const limit = usePageSize('sendmemes_ui_images_page_size', 10)
const { previewSize } = usePreviewSize()

const apiAlbumIdInput = ref('')
const apiAlbumId = ref('')
// Set when the album scope came from a route query (Albums page "View images"
// link) so it can be shown as a clearable badge distinct from manual filtering.
const scopedFromRoute = ref(false)

type ImageSortKey = 'id' | 'album_id' | 'url' | 'source' | 'guild_id' | 'file_id'
const sortKey = ref<ImageSortKey>('id')
const sortDir = ref<'asc' | 'desc'>('asc')

// 'text' searches the words the OCR reader found in a picture, the way the
// viewer does: case, spacing and full-width forms ignored. 'all' leaves it out.
type ImageFilterField = 'all' | 'id' | 'album_id' | 'url' | 'source' | 'guild_id' | 'file_id' | 'text'
const filterFieldInput = ref<ImageFilterField>('all')
const filterTextInput = ref('')
const filterField = ref<ImageFilterField>('all')
const filterText = ref('')

// Files a sync no longer finds are soft-deleted, not dropped, so they stay out
// of the way until someone asks to see them.
const includeDeleted = ref(false)

// Pictures whose detail is open: the text read off them, and a box to correct
// it. Videos are not read, so they have no detail to open.
const expanded = ref<Set<number>>(new Set())

function hasDetail(img: Image) {
  return img.kind !== 'video'
}

function toggleExpand(img: Image) {
  const next = new Set(expanded.value)
  if (!next.delete(img.id)) next.add(img.id)
  expanded.value = next
}

const newImage = ref({
  url: '',
  source: '',
  guild_id: '',
  album_id: '',
  file_id: '',
})
const createOpen = ref(false)

const editingImageId = ref<number | null>(null)
const editingImage = ref({
  url: '',
  source: '',
  guild_id: '',
  album_id: '',
  file_id: '',
})

function applyFilters() {
  apiAlbumId.value = apiAlbumIdInput.value.trim()
  filterField.value = filterFieldInput.value
  filterText.value = filterTextInput.value
  offset.value = 0
}

// Keep the album scope in sync with ?album_id=… so the Albums page's "View
// images" link (and browser back/forward) both work as expected.
function syncAlbumScopeFromRoute() {
  const q = route.query.album_id
  const id = typeof q === 'string' ? q : ''
  apiAlbumIdInput.value = id
  apiAlbumId.value = id
  scopedFromRoute.value = id !== ''
}

syncAlbumScopeFromRoute()

watch(() => route.query.album_id, syncAlbumScopeFromRoute)

// An album an external page views (a cg/2 work, say) holds more than the
// files listed here; the scope badge offers that page.
const scopedPages = computed<ExtPage[]>(() => {
  const id = Number(apiAlbumId.value)
  return scopedFromRoute.value && Number.isInteger(id) && id > 0 ? pagesForAlbum(id) : []
})
watch(scopedFromRoute, (on) => on && void loadAlbumPages(), { immediate: true })

function openScopedIn(p: ExtPage) {
  router.push({ path: `/ext/${encodeURIComponent(p.name)}`, query: { album: apiAlbumId.value } })
}

function clearAlbumScope() {
  apiAlbumIdInput.value = ''
  apiAlbumId.value = ''
  scopedFromRoute.value = false
  if (route.query.album_id !== undefined) {
    const query = { ...route.query }
    delete query.album_id
    router.replace({ path: route.path, query })
  }
}

function toggleSort(key: ImageSortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortKey.value = key
    sortDir.value = 'asc'
  }
  offset.value = 0
}

function sortLabel(key: ImageSortKey) {
  if (sortKey.value !== key) return ''
  return sortDir.value === 'asc' ? '↑' : '↓'
}

async function refresh() {
  const page = await listImages({
    offset: offset.value,
    limit: limit.value,
    albumId: apiAlbumId.value || undefined,
    sortBy: sortKey.value,
    sortOrder: sortDir.value,
    filterField: filterField.value,
    filterQ: filterText.value,
    includeDeleted: includeDeleted.value,
  })
  images.value = page.items
  total.value = page.total
  offset.value = page.offset
  limit.value = page.limit
}

async function onCreate() {
  await createImage(newImage.value)
  pushToast('Image created', 'success')
  newImage.value = { url: '', source: '', guild_id: '', album_id: '', file_id: '' }
  createOpen.value = false
  await refresh()
}

async function onUpdate(id: number) {
  await updateImage(id, editingImage.value)
  pushToast('Image updated', 'success')
  editingImageId.value = null
  editingImage.value = { url: '', source: '', guild_id: '', album_id: '', file_id: '' }
  await refresh()
}

async function onDelete(id: number) {
  if (!window.confirm(`Delete image ${id}?`)) return
  await deleteImage(id)
  pushToast('Image deleted', 'success')
  await refresh()
}

function openCreate() {
  newImage.value = { url: '', source: '', guild_id: '', album_id: '', file_id: '' }
  createOpen.value = true
}

// ------------------------------------------------------------ selection --

// Ticked rows by id, with their kind: only pictures have text to read again.
// Kept across pages, so a selection can span several of them.
const selected = ref<Map<number, string>>(new Map())
const pageIds = computed(() => images.value.map((i) => i.id))
const pageSelected = computed(() => pageIds.value.filter((id) => selected.value.has(id)).length)
const allOnPage = computed(() => pageIds.value.length > 0 && pageSelected.value === pageIds.value.length)
const offPage = computed(() => selected.value.size - pageSelected.value)
const selectedPictures = computed(() => [...selected.value].filter(([, kind]) => kind !== 'video').map(([id]) => id))

function toggleRow(img: Image) {
  const next = new Map(selected.value)
  if (!next.delete(img.id)) next.set(img.id, img.kind)
  selected.value = next
}

function togglePage() {
  const next = new Map(selected.value)
  if (allOnPage.value) {
    for (const img of images.value) next.delete(img.id)
  } else {
    for (const img of images.value) next.set(img.id, img.kind)
  }
  selected.value = next
}

function clearSelection() {
  selected.value = new Map()
}

async function onReadAgain() {
  const ids = selectedPictures.value
  if (!ids.length) return
  const ok = await confirm({
    title: `Read ${ids.length} picture${ids.length === 1 ? '' : 's'} again?`,
    message: 'Their text is cleared and the reader goes over them again on its next round. Text someone corrected by hand is kept.',
    confirmLabel: 'Read again',
  })
  if (!ok) return
  try {
    const res = await resetImageTextFor(ids)
    pushToast(
      res.reset
        ? `${res.reset} picture${res.reset === 1 ? '' : 's'} queued to be read again`
        : 'Nothing to redo — none of them had been read yet, or their text was corrected by hand',
      res.reset ? 'success' : 'info',
    )
    clearSelection()
    expanded.value = new Set()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  }
}

watch([offset, limit, sortKey, sortDir, filterField, filterText, apiAlbumId, includeDeleted], () => {
  runTask(refresh)
}, { immediate: true })
</script>

<template>
  <section class="panel">
    <div class="toolbar">
      <h2 class="toolbarTitle">Images</h2>
      <div class="toolbarFilters toolbarFiltersWide">
        <label class="toolbarLabel">
          Album ID (API scope)
          <input v-model="apiAlbumIdInput" placeholder="optional" title="Restrict list to one album on the server" @keydown.enter="applyFilters" />
        </label>
        <select v-model="filterFieldInput" class="selectCompact" title="Filter column">
          <option value="all">All fields</option>
          <option value="id">ID</option>
          <option value="album_id">Album ID</option>
          <option value="url">URL</option>
          <option value="source">Source</option>
          <option value="guild_id">Guild ID</option>
          <option value="file_id">File ID</option>
          <option value="text">Text</option>
        </select>
        <input
          v-model="filterTextInput"
          class="inputGrow"
          :placeholder="filterFieldInput === 'text' ? 'Words in the picture…' : 'Filter query…'"
          @keydown.enter="applyFilters"
        />
        <button type="button" class="btnCompact" :disabled="busy" @click="applyFilters">Apply</button>
      </div>
      <div class="toolbarActions">
        <label class="toggleLabel" title="Files a sync no longer finds in the source. The rows are kept, and revive on their own if the file comes back.">
          <input v-model="includeDeleted" type="checkbox" @change="offset = 0" />
          Show deleted
        </label>
        <button type="button" class="btnCompact" :disabled="busy" @click="runTask(refresh)">Refresh</button>
        <button type="button" class="btnCompact btnPrimary" :disabled="busy" @click="openCreate">Create</button>
      </div>
    </div>
    <div v-if="scopedFromRoute" class="toolbarSecondary">
      <span class="scopeBadge">
        Scoped to album #{{ apiAlbumId }}
        <button type="button" class="btnCompact scopeBadgeClear" @click="clearAlbumScope">Clear ×</button>
      </span>
      <template v-if="scopedPages.length">
        <span class="muted">These are only the album's plain files.</span>
        <button v-for="p in scopedPages" :key="p.name" type="button" class="btnCompact btnPrimary" @click="openScopedIn(p)">
          Open in {{ p.title }}
        </button>
      </template>
    </div>
    <p class="muted tableHint">
      Album ID limits rows to one album; filter and sort apply to <strong>all matching rows</strong> before pagination.
      Files a sync no longer finds are hidden unless <strong>Show deleted</strong> is on.
      Open a picture's ID to see the text read off it and correct it. Tick pictures, on any page, to have their text read again.
    </p>

    <div class="progressBar" :class="{ progressBarActive: busy }" role="progressbar" aria-label="Working" :aria-busy="busy"></div>

    <Pagination
      :total="total"
      :offset="offset"
      :limit="limit"
      :busy="busy"
      @update:offset="(v: number) => (offset = v)"
      @update:limit="(v: number) => (limit = v)"
    />

    <table class="tableResponsive">
      <thead>
        <tr>
          <th class="colCheck">
            <input
              type="checkbox"
              :checked="allOnPage"
              :indeterminate="pageSelected > 0 && !allOnPage"
              :disabled="!images.length"
              aria-label="Select every row on this page"
              @change="togglePage"
            />
          </th>
          <th class="sortable" @click="toggleSort('id')">ID {{ sortLabel('id') }}</th>
          <th v-if="previewSize !== 'off'">Preview</th>
          <th class="sortable" @click="toggleSort('url')">URL {{ sortLabel('url') }}</th>
          <th>Kind</th>
          <th class="sortable" @click="toggleSort('source')">Source {{ sortLabel('source') }}</th>
          <th class="sortable" @click="toggleSort('guild_id')">Guild ID {{ sortLabel('guild_id') }}</th>
          <th class="sortable" @click="toggleSort('album_id')">Album ID {{ sortLabel('album_id') }}</th>
          <th class="sortable" @click="toggleSort('file_id')">File ID {{ sortLabel('file_id') }}</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="img in images" :key="img.id">
        <tr :class="{ rowOpen: expanded.has(img.id), rowSelected: selected.has(img.id) }">
          <td class="colCheck" data-label="Select">
            <input type="checkbox" :checked="selected.has(img.id)" :aria-label="`Select ${img.url}`" @change="toggleRow(img)" />
          </td>
          <td data-label="ID">
            <button
              v-if="hasDetail(img)"
              type="button"
              class="idToggle"
              :aria-expanded="expanded.has(img.id)"
              :aria-controls="`image-${img.id}-detail`"
              title="Show the text read off this picture"
              @click="toggleExpand(img)"
            >
              <span class="rowCaret" aria-hidden="true">{{ expanded.has(img.id) ? '▾' : '▸' }}</span>{{ img.id }}
            </button>
            <template v-else>{{ img.id }}</template>
          </td>
          <td v-if="previewSize !== 'off'" data-label="Preview">
            <ThumbPreview
              :src="img.kind === 'video' ? undefined : img.preview_url"
              :alt="img.url"
              :size="previewSize"
              :placeholder="img.kind === 'video' ? '🎬' : 'N/A'"
              :placeholder-title="img.kind === 'video' ? 'Video file' : undefined"
            />
          </td>
          <td class="urlCell" data-label="URL">
            <input v-if="editingImageId === img.id" v-model="editingImage.url" class="inputInlineEdit wide" />
            <template v-else>
              <span>{{ img.url }}</span>
              <span
                v-if="img.deleted_at"
                class="deletedBadge"
                :title="`Not found in the source since ${formatAbsolute(img.deleted_at)} — the row is kept, and revives if the file comes back`"
              >deleted</span>
            </template>
          </td>
          <td data-label="Kind">{{ img.kind }}</td>
          <td data-label="Source">
            <input v-if="editingImageId === img.id" v-model="editingImage.source" class="inputInlineEdit" />
            <span v-else>{{ img.source || '-' }}</span>
          </td>
          <td data-label="Guild ID">
            <input v-if="editingImageId === img.id" v-model="editingImage.guild_id" class="inputInlineEdit" />
            <span v-else>{{ img.guild_id || '-' }}</span>
          </td>
          <td data-label="Album ID">
            <input v-if="editingImageId === img.id" v-model="editingImage.album_id" class="inputInlineEdit" />
            <span v-else>{{ img.album_id || '-' }}</span>
          </td>
          <td data-label="File ID">
            <input v-if="editingImageId === img.id" v-model="editingImage.file_id" class="inputInlineEdit" />
            <span v-else>{{ img.file_id || '-' }}</span>
          </td>
          <td class="colActions">
            <div class="rowActions">
              <template v-if="editingImageId === img.id">
                <button type="button" class="btnCompact btnPrimary" :disabled="busy" @click="runTask(() => onUpdate(img.id))">Save</button>
                <button type="button" class="btnCompact" @click="editingImageId = null">Cancel</button>
              </template>
              <template v-else>
                <button
                  type="button"
                  class="btnCompact"
                  @click="
                    editingImageId = img.id;
                    editingImage = {
                      url: img.url || '',
                      source: img.source || '',
                      guild_id: img.guild_id || '',
                      album_id: String(img.album_id || ''),
                      file_id: String(img.file_id || ''),
                    };
                  "
                >Edit</button>
                <button type="button" class="btnCompact btnDanger" :disabled="busy" @click="runTask(() => onDelete(img.id))">Delete</button>
              </template>
            </div>
          </td>
        </tr>
        <tr v-if="expanded.has(img.id) && hasDetail(img)" :id="`image-${img.id}-detail`" :key="`${img.id}-detail`" class="rowDetail">
          <td :colspan="previewSize !== 'off' ? 10 : 9">
            <ImageTextEditor :image="img" />
          </td>
        </tr>
        </template>
      </tbody>
    </table>

    <BatchBar v-if="selected.size" :count="selected.size" :noun="['row', 'rows']" :off-page="offPage" @clear="clearSelection">
      <button
        type="button"
        class="btnCompact"
        :disabled="busy || !selectedPictures.length"
        :title="selectedPictures.length ? 'Clear the text read off these pictures and read them again' : 'Videos have no text to read'"
        @click="runTask(onReadAgain)"
      >
        Read text again ({{ selectedPictures.length }})
      </button>
    </BatchBar>

    <Pagination
      :total="total"
      :offset="offset"
      :limit="limit"
      :busy="busy"
      @update:offset="(v: number) => (offset = v)"
      @update:limit="(v: number) => (limit = v)"
    />

    <Teleport to="body">
      <div v-if="createOpen" class="modalBackdrop" @click.self="createOpen = false">
        <div class="modalPanel modalPanelWide" role="dialog" aria-modal="true" aria-labelledby="createImageTitle">
          <h3 id="createImageTitle" class="modalTitle">New image</h3>
          <div class="modalGrid">
            <label class="modalField">
              URL
              <input v-model="newImage.url" placeholder="url" />
            </label>
            <label class="modalField">
              Source
              <input v-model="newImage.source" placeholder="source" />
            </label>
            <label class="modalField">
              Guild ID
              <input v-model="newImage.guild_id" placeholder="guild_id" />
            </label>
            <label class="modalField">
              Album ID
              <input v-model="newImage.album_id" placeholder="album_id" />
            </label>
            <label class="modalField">
              File ID
              <input v-model="newImage.file_id" placeholder="file_id" />
            </label>
          </div>
          <div class="modalActions">
            <button type="button" @click="createOpen = false">Cancel</button>
            <button type="button" class="btnPrimary" :disabled="busy || !newImage.url.trim()" @click="runTask(onCreate)">Create</button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
/* The ID doubles as the row's disclosure button, like the caret cell on Albums,
   but a real button so it can be reached from the keyboard. */
.idToggle {
  display: inline-flex;
  align-items: baseline;
  gap: var(--sp-1);
  padding: 0;
  border: 0;
  background: none;
  color: var(--link);
  font: inherit;
  white-space: nowrap;
}

.idToggle:hover {
  text-decoration: underline;
  text-underline-offset: 0.15em;
}
</style>
