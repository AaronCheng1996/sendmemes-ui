<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import type { Album, AlbumBatchChange, AlbumSendMode, ExtPage, Image, TagCount } from '../types/admin'
import {
  createAlbum,
  deleteAlbum,
  errorMessage,
  listAlbumMedia,
  listAlbumTags,
  listAlbums,
  sendAlbumTest,
  updateAlbum,
  updateAlbumsBatch,
} from '../services/adminApi'
import { useJobs } from '../composables/useJobs'
import { useAsyncTask } from '../composables/useAsyncTask'
import { useToast } from '../composables/useToast'
import { usePageSize } from '../composables/usePageSize'
import { usePreviewSize } from '../composables/usePreviewSize'
import { useOptions } from '../composables/useOptions'
import { loadAlbumPages, pagesForAlbum } from '../composables/useExtPages'
import AlbumBatchDialog from '../components/AlbumBatchDialog.vue'
import BatchBar from '../components/BatchBar.vue'
import AlbumFilesList from '../components/AlbumFilesList.vue'
import AttributesForm from '../components/AttributesForm.vue'
import DisplayPicker from '../components/DisplayPicker.vue'
import MediaStrip from '../components/MediaStrip.vue'
import Pagination from '../components/Pagination.vue'
import TagInput from '../components/TagInput.vue'
import ThumbPreview from '../components/ThumbPreview.vue'
import { formatAbsolute, formatRelative } from '../utils/time'
import { displayLabel, formatAttributes, parseAttributes } from '../utils/displays'
import { sendModes } from '../utils/sendModes'

const router = useRouter()
const { pushToast } = useToast()
const { busy, runTask } = useAsyncTask()
const { start: startJobs } = useJobs()
const albums = ref<Album[]>([])
const total = ref(0)
const offset = ref(0)
const limit = usePageSize('sendmemes_ui_albums_page_size', 10)
const { previewSize } = usePreviewSize()

type AlbumSortKey = 'updated' | 'name' | 'positive_rating' | 'cover' | 'media_count'
// Newest activity first: the albums that just gained files are the ones worth
// looking at, and an id column told nobody anything.
const sortKey = ref<AlbumSortKey>('updated')
const sortDir = ref<'asc' | 'desc'>('desc')

// Expanded rows and the first few files each holds, fetched on first expand.
const expanded = ref<Set<number>>(new Set())
const media = ref<Record<number, Image[]>>({})
const loadingMedia = ref<Set<number>>(new Set())

async function toggleExpand(a: Album) {
  const next = new Set(expanded.value)
  if (next.delete(a.id)) {
    expanded.value = next
    return
  }
  next.add(a.id)
  expanded.value = next
  if (media.value[a.id] || loadingMedia.value.has(a.id)) return

  loadingMedia.value = new Set(loadingMedia.value).add(a.id)
  try {
    // Six is what the strip shows. The endpoint puts the cover first and
    // resolves preview URLs, which is what makes the thumbnails load at all.
    media.value = { ...media.value, [a.id]: await listAlbumMedia(a.id, 6) }
  } catch {
    media.value = { ...media.value, [a.id]: [] }
  } finally {
    const done = new Set(loadingMedia.value)
    done.delete(a.id)
    loadingMedia.value = done
  }
}

type AlbumFilterField = 'all' | 'id' | 'name' | 'tags' | 'positive_rating' | 'cover'
const filterFieldInput = ref<AlbumFilterField>('all')
const filterTextInput = ref('')
const filterField = ref<AlbumFilterField>('all')
const filterText = ref('')

// Albums whose source folder vanished are soft-deleted, not dropped, so they
// stay out of the way until someone asks to see them.
const includeMissing = ref(false)

// Tags: every one the library uses, and the ones the list is narrowed to (an
// album must carry all of them). A bot that predates tags lists none, which
// hides the bar.
const libraryTags = ref<TagCount[]>([])
const tagFilter = ref<string[]>([])
const tagNames = computed(() => libraryTags.value.map((t) => t.tag))
const TAG_BAR_LIMIT = 30
const showAllTags = ref(false)
const shownTags = computed(() => {
  const all = libraryTags.value
  if (showAllTags.value || all.length <= TAG_BAR_LIMIT) return all
  // The tags filtered on stay in view even when they are rarely used.
  const top = all.slice(0, TAG_BAR_LIMIT)
  const extra = all.slice(TAG_BAR_LIMIT).filter((t) => tagFiltered(t.tag))
  return [...top, ...extra]
})

function tagFiltered(tag: string): boolean {
  const l = tag.toLowerCase()
  return tagFilter.value.some((t) => t.toLowerCase() === l)
}

function toggleTagFilter(tag: string) {
  const l = tag.toLowerCase()
  tagFilter.value = tagFiltered(tag) ? tagFilter.value.filter((t) => t.toLowerCase() !== l) : [...tagFilter.value, tag]
  offset.value = 0
}

/** The tags a sync gave the album that it does not also carry as its own. */
function autoOnly(a: Album): string[] {
  const own = new Set((a.tags ?? []).map((t) => t.toLowerCase()))
  return (a.auto_tags ?? []).filter((t) => !own.has(t.toLowerCase()))
}

// Deep links from Stats and the audit log: ?q=<album name>, ?sort=rating,
// ?missing=1.
const query = useRoute().query
if (typeof query.q === 'string' && query.q.trim()) {
  filterFieldInput.value = filterField.value = 'name'
  filterTextInput.value = filterText.value = query.q.trim()
}
if (query.sort === 'rating') sortKey.value = 'positive_rating'
if (query.missing === '1') includeMissing.value = true
if (typeof query.tag === 'string' && query.tag.trim()) tagFilter.value = [query.tag.trim()]

const newAlbumName = ref('')
const newAlbumSendMode = ref<AlbumSendMode>('Random')
const newAlbumSendConfigJSON = ref('')
const createOpen = ref(false)
const editingAlbumId = ref<number | null>(null)
const editingAlbumName = ref('')
const editingAlbumSendMode = ref<AlbumSendMode>('Random')
const editingAlbumSendConfigJSON = ref('')

const SEND_CONFIG_HINT = 'JSON overrides: batch_size, include_cover, ordered, caption, nsfw. Leave empty for defaults.'
const configEditAlbum = ref<Album | null>(null)
const configEditJSON = ref('')
const configEditError = ref('')
const configEditDisplay = ref('')
const configEditDisplayValid = ref(true)
const configEditAttributes = ref('')
const configEditTags = ref<string[]>([])
const attributesError = computed(() => {
  const parsed = parseAttributes(configEditAttributes.value)
  return 'error' in parsed ? parsed.error : ''
})

// Settings → Viewer extensions may describe attributes with a JSON Schema;
// the editor is then a form, with the JSON a click away.
const options = useOptions()
const attributesSchema = computed(() => {
  const s = options.value.album_attributes_schema
  return s && s.properties && Object.keys(s.properties).length ? s : null
})
const attributesAsJSON = ref(false)
const attributesFormValid = ref(true)
const attributesObject = computed<Record<string, unknown>>({
  get: () => {
    const parsed = parseAttributes(configEditAttributes.value)
    return 'value' in parsed ? parsed.value : {}
  },
  set: (o) => {
    configEditAttributes.value = formatAttributes(o)
  },
})
const attributesInForm = computed(() => attributesSchema.value !== null && !attributesAsJSON.value && !attributesError.value)

function isValidJSON(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed) return true
  try {
    JSON.parse(trimmed)
    return true
  } catch {
    return false
  }
}

function applyFilter() {
  filterField.value = filterFieldInput.value
  filterText.value = filterTextInput.value
  offset.value = 0
}

function toggleSort(key: AlbumSortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
  } else {
    sortKey.value = key
    sortDir.value = 'asc'
  }
  offset.value = 0
}

function sortLabel(key: AlbumSortKey) {
  if (sortKey.value !== key) return ''
  return sortDir.value === 'asc' ? '↑' : '↓'
}

async function refresh() {
  const [page, tags] = await Promise.all([
    listAlbums({
      offset: offset.value,
      limit: limit.value,
      sortBy: sortKey.value,
      sortOrder: sortDir.value,
      filterField: filterField.value,
      filterQ: filterText.value,
      includeMissing: includeMissing.value,
      tags: tagFilter.value,
    }),
    listAlbumTags(includeMissing.value),
  ])
  libraryTags.value = tags
  albums.value = page.items
  total.value = page.total
  offset.value = page.offset
  limit.value = page.limit
  // Which of them open in an external page (a cg/2 work in its tool, say).
  void loadAlbumPages()
}

async function onCreate() {
  if (!newAlbumName.value.trim()) return
  if (!isValidJSON(newAlbumSendConfigJSON.value)) return
  await createAlbum({
    name: newAlbumName.value.trim(),
    send_mode: newAlbumSendMode.value,
    send_config_json: newAlbumSendConfigJSON.value,
  })
  pushToast('Album created', 'success')
  newAlbumName.value = ''
  newAlbumSendMode.value = 'Random'
  newAlbumSendConfigJSON.value = ''
  createOpen.value = false
  await refresh()
}

async function onUpdate(id: number) {
  if (!editingAlbumName.value.trim()) return
  await updateAlbum(id, {
    name: editingAlbumName.value.trim(),
    send_mode: editingAlbumSendMode.value,
    // Inline row editing only touches name/mode; carry the existing config
    // through untouched (edited separately via the Config modal).
    send_config_json: editingAlbumSendConfigJSON.value,
  })
  pushToast('Album updated', 'success')
  editingAlbumId.value = null
  editingAlbumName.value = ''
  editingAlbumSendMode.value = 'Random'
  editingAlbumSendConfigJSON.value = ''
  await refresh()
}

function openConfigEdit(a: Album) {
  configEditAlbum.value = a
  configEditJSON.value = a.send_config_json ?? ''
  configEditError.value = ''
  configEditDisplay.value = a.display ?? ''
  configEditAttributes.value = formatAttributes(a.attributes)
  configEditTags.value = [...(a.tags ?? [])]
  attributesAsJSON.value = false
  attributesFormValid.value = true
}

async function onSaveConfig() {
  const album = configEditAlbum.value
  if (!album) return
  if (!isValidJSON(configEditJSON.value)) {
    configEditError.value = 'Not valid JSON.'
    return
  }
  const attrs = parseAttributes(configEditAttributes.value)
  if ('error' in attrs || !configEditDisplayValid.value) return
  if (attributesInForm.value && !attributesFormValid.value) return
  await updateAlbum(album.id, {
    name: album.name,
    send_mode: album.send_mode,
    send_config_json: configEditJSON.value,
    // A bot that predates these sends neither, and its albums are left
    // without them rather than given values it would reject.
    ...(album.display !== undefined ? { display: configEditDisplay.value, attributes: attrs.value } : {}),
    ...(album.tags !== undefined ? { tags: configEditTags.value } : {}),
  })
  pushToast('Album settings updated', 'success')
  configEditAlbum.value = null
  await refresh()
}

async function onSendTest(albumId: number) {
  await sendAlbumTest(albumId)
  pushToast('Send test queued — running in the background', 'info')
  startJobs()
}

async function onDelete(id: number) {
  if (!window.confirm(`Delete album ${id}?`)) return
  await deleteAlbum(id)
  pushToast('Album deleted', 'success')
  await refresh()
}

function openCreate() {
  newAlbumName.value = ''
  newAlbumSendMode.value = 'Random'
  newAlbumSendConfigJSON.value = ''
  createOpen.value = true
}

// ------------------------------------------------------------ selection --

// Picked albums by id, with the name kept for the dialog. A Map rather than
// the page's rows, so a selection survives paging and filtering: pick some on
// one page, a few more on the next, then edit them together.
const selected = ref<Map<number, string>>(new Map())
const batchOpen = ref(false)
const batchSaving = ref(false)

const pageIds = computed(() => albums.value.map((a) => a.id))
const pageSelected = computed(() => pageIds.value.filter((id) => selected.value.has(id)).length)
const allOnPage = computed(() => pageIds.value.length > 0 && pageSelected.value === pageIds.value.length)
const offPage = computed(() => selected.value.size - pageSelected.value)
const selectedList = computed(() => [...selected.value].map(([id, name]) => ({ id, name })))

function toggleRow(a: Album) {
  const next = new Map(selected.value)
  if (!next.delete(a.id)) next.set(a.id, a.name)
  selected.value = next
}

function togglePage() {
  const next = new Map(selected.value)
  if (allOnPage.value) {
    for (const a of albums.value) next.delete(a.id)
  } else {
    for (const a of albums.value) next.set(a.id, a.name)
  }
  selected.value = next
}

function clearSelection() {
  selected.value = new Map()
}

async function onBatchApply(change: AlbumBatchChange) {
  batchSaving.value = true
  try {
    const res = await updateAlbumsBatch([...selected.value.keys()], change)
    pushToast(`Updated ${res.updated} album${res.updated === 1 ? '' : 's'}`, 'success')
    batchOpen.value = false
    clearSelection()
    await refresh()
  } catch (e) {
    // The bot checks every album before writing any, so a failure here has
    // changed nothing; the dialog stays open to fix and retry.
    pushToast(errorMessage(e), 'error')
  } finally {
    batchSaving.value = false
  }
}

function viewImages(albumId: number) {
  router.push({ path: '/images', query: { album_id: String(albumId) } })
}

/** Opens an album in a page that views it, in the dashboard's frame. */
function openInPage(p: ExtPage, albumId: number) {
  router.push({ path: `/ext/${encodeURIComponent(p.name)}`, query: { album: String(albumId) } })
}

function startEdit(a: Album) {
  editingAlbumId.value = a.id
  editingAlbumName.value = a.name
  editingAlbumSendMode.value = (a.send_mode as AlbumSendMode) ?? 'Random'
  editingAlbumSendConfigJSON.value = a.send_config_json ?? ''
}

watch([offset, limit, sortKey, sortDir, filterField, filterText, includeMissing, tagFilter], () => {
  runTask(refresh)
}, { immediate: true })
</script>

<template>
  <section class="panel">
    <div class="toolbar">
      <h2 class="toolbarTitle">Albums</h2>
      <div class="toolbarFilters">
        <select v-model="filterFieldInput" class="selectCompact" title="Filter column">
          <option value="all">All fields</option>
          <option value="id">ID</option>
          <option value="name">Name</option>
          <option value="tags">Tags</option>
          <option value="positive_rating">Rating</option>
          <option value="cover">Cover (yes/no)</option>
        </select>
        <input v-model="filterTextInput" class="inputGrow" placeholder="Filter query…" @keydown.enter="applyFilter" />
        <button type="button" class="btnCompact" :disabled="busy" @click="applyFilter">Apply filter</button>
      </div>
      <div class="toolbarActions">
        <label class="toggleLabel" title="Albums whose source folder disappeared. They keep their rating and config, and come back on their own if the folder returns.">
          <input v-model="includeMissing" type="checkbox" @change="offset = 0" />
          Show missing
        </label>
        <button type="button" class="btnCompact" :disabled="busy" @click="runTask(refresh)">Refresh</button>
        <button type="button" class="btnCompact btnPrimary" :disabled="busy" @click="openCreate">Create</button>
      </div>
    </div>
    <div class="progressBar" :class="{ progressBarActive: busy }" role="progressbar" aria-label="Working" :aria-busy="busy"></div>
    <div v-if="libraryTags.length || tagFilter.length" class="tagBar" role="group" aria-label="Filter by tag">
      <span class="tagBarLabel">Tags</span>
      <span class="chips">
        <button
          v-for="t in shownTags"
          :key="t.tag"
          type="button"
          class="chip"
          :class="{ selected: tagFiltered(t.tag) }"
          :aria-pressed="tagFiltered(t.tag)"
          :title="`${t.albums} album${t.albums === 1 ? '' : 's'}: ${t.manual} by hand, ${t.auto} from a sync`"
          @click="toggleTagFilter(t.tag)"
        >
          {{ t.tag }} · {{ t.albums }}
        </button>
        <button v-if="libraryTags.length > TAG_BAR_LIMIT" type="button" class="chip" @click="showAllTags = !showAllTags">
          {{ showAllTags ? 'Fewer' : `All ${libraryTags.length}` }}
        </button>
        <button v-if="tagFilter.length" type="button" class="chip" @click="tagFilter = []; offset = 0">Clear</button>
      </span>
    </div>
    <p class="muted tableHint">
      Filter and sort apply to <strong>all rows</strong> in the database; this table shows one page of results.
      Albums whose source folder disappeared are hidden unless <strong>Show missing</strong> is on.
      Tick albums, on any page, to change their send settings or tags together. Picking several tags shows the albums carrying all of them.
    </p>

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
              :disabled="!albums.length"
              aria-label="Select every album on this page"
              @change="togglePage"
            />
          </th>
          <th class="sortable" @click="toggleSort('updated')">Updated {{ sortLabel('updated') }}</th>
          <th>Cover</th>
          <th v-if="previewSize !== 'off'">Preview</th>
          <th class="sortable nameCol" @click="toggleSort('name')">Name {{ sortLabel('name') }}</th>
          <th class="sortable" @click="toggleSort('media_count')">Count {{ sortLabel('media_count') }}</th>
          <th>Send mode</th>
          <th class="sortable" @click="toggleSort('positive_rating')">Rating {{ sortLabel('positive_rating') }}</th>
          <th>Actions</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="a in albums" :key="a.id">
        <tr :class="{ rowOpen: expanded.has(a.id), rowSelected: selected.has(a.id) }">
          <td class="colCheck" data-label="Select">
            <input type="checkbox" :checked="selected.has(a.id)" :aria-label="`Select ${a.name}`" @change="toggleRow(a)" />
          </td>
          <td class="rowClickable updatedCell" data-label="Updated" :title="a.updated_at ? formatAbsolute(a.updated_at) : ''" @click="toggleExpand(a)">
            <span class="rowCaret">{{ expanded.has(a.id) ? '▾' : '▸' }}</span>
            {{ a.updated_at ? formatRelative(a.updated_at) : '-' }}
          </td>
          <td data-label="Cover">
            <span v-if="a.has_cover" class="coverIcon has" :title="`Cover image #${a.cover_image_id ?? ''}`">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="10" fill="currentColor" />
                <path d="M7 12.5l3.3 3.3L17 9.5" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </span>
            <span v-else class="coverIcon none" title="No cover">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
              </svg>
            </span>
          </td>
          <td v-if="previewSize !== 'off'" data-label="Preview">
            <ThumbPreview :src="a.preview_url" :alt="a.name" :size="previewSize" placeholder="empty" />
          </td>
          <td class="nameCol" data-label="Name">
            <input v-if="editingAlbumId === a.id" v-model="editingAlbumName" class="inputInlineEdit" />
            <template v-else>
              <span class="nameText" :title="a.name">{{ a.name }}</span>
              <span
                v-if="a.missing_since"
                class="missingBadge"
                :title="`Source folder not found since ${formatAbsolute(a.missing_since)} — its files are retired with it, and both come back if the folder reappears`"
              >missing</span>
              <span v-if="a.tags?.length || autoOnly(a).length" class="rowTags">
                <button
                  v-for="t in a.tags ?? []"
                  :key="`own-${t}`"
                  type="button"
                  class="rowTag"
                  :class="{ rowTagOn: tagFiltered(t) }"
                  :title="`Show the albums tagged ${t}`"
                  @click="toggleTagFilter(t)"
                >{{ t }}</button>
                <button
                  v-for="t in autoOnly(a)"
                  :key="`auto-${t}`"
                  type="button"
                  class="rowTag rowTagAuto"
                  :class="{ rowTagOn: tagFiltered(t) }"
                  :title="`Given by a sync. Show the albums tagged ${t}`"
                  @click="toggleTagFilter(t)"
                >{{ t }}</button>
              </span>
            </template>
          </td>
          <td class="countCell" data-label="Count">{{ a.media_count ?? 0 }}</td>
          <td data-label="Send mode">
            <select v-if="editingAlbumId === a.id" v-model="editingAlbumSendMode" class="selectCompact sendModeSelect">
              <option v-for="m in sendModes()" :key="m" :value="m">{{ m }}</option>
            </select>
            <template v-else>
              <span>{{ a.send_mode }}</span>
              <span v-if="a.display" class="displayTag" title="How sendmemes-web shows this album">web: {{ displayLabel(a.display) }}</span>
            </template>
          </td>
          <td data-label="Rating">{{ a.positive_rating ?? 0 }}</td>
          <td class="colActions">
            <div class="rowActions">
              <template v-if="editingAlbumId === a.id">
                <button type="button" class="btnCompact btnPrimary" :disabled="busy" @click="runTask(() => onUpdate(a.id))">Save</button>
                <button type="button" class="btnCompact" @click="editingAlbumId = null">Cancel</button>
              </template>
              <template v-else>
                <button
                  v-for="p in pagesForAlbum(a.id)"
                  :key="p.name"
                  type="button"
                  class="btnCompact btnPrimary"
                  :title="`Open this album in ${p.title}, which shows what its files hold`"
                  @click="openInPage(p, a.id)"
                >
                  {{ p.title }}
                </button>
                <button type="button" class="btnCompact" @click="viewImages(a.id)">View images</button>
                <button type="button" class="btnCompact" @click="startEdit(a)">Edit</button>
                <button type="button" class="btnCompact" title="Send config (batch size, cover, order, caption, NSFW), viewer display and attributes" @click="openConfigEdit(a)">Config</button>
                <button type="button" class="btnCompact" title="Send a test message to the schedule channel (caption [TEST] …)" :disabled="busy" @click="runTask(() => onSendTest(a.id))">Send test</button>
                <button type="button" class="btnCompact btnDanger" :disabled="busy" @click="runTask(() => onDelete(a.id))">Delete</button>
              </template>
            </div>
          </td>
        </tr>
        <tr v-if="expanded.has(a.id)" :key="`${a.id}-detail`" class="rowDetail">
          <td :colspan="previewSize !== 'off' ? 9 : 8">
            <p v-if="loadingMedia.has(a.id)" class="detailNote">Loading files…</p>
            <MediaStrip
              v-else-if="(media[a.id] ?? []).length"
              :items="media[a.id]"
              :total="a.media_count ?? 0"
              cover-first
            />
            <p v-else class="detailNote">This album holds no files.</p>
          </td>
        </tr>
        </template>
      </tbody>
    </table>

    <BatchBar v-if="selected.size" :count="selected.size" :noun="['album', 'albums']" :off-page="offPage" @clear="clearSelection">
      <button type="button" class="btnCompact btnPrimary" :disabled="busy" @click="batchOpen = true">Edit selected…</button>
    </BatchBar>

    <Pagination
      :total="total"
      :offset="offset"
      :limit="limit"
      :busy="busy"
      @update:offset="(v: number) => (offset = v)"
      @update:limit="(v: number) => (limit = v)"
    />

    <AlbumBatchDialog
      :open="batchOpen"
      :albums="selectedList"
      :busy="batchSaving"
      :tag-suggestions="tagNames"
      @close="batchOpen = false"
      @apply="onBatchApply"
    />

    <Teleport to="body">
      <div v-if="createOpen" class="modalBackdrop" @click.self="createOpen = false">
        <div class="modalPanel" role="dialog" aria-modal="true" aria-labelledby="createAlbumTitle">
          <h3 id="createAlbumTitle" class="modalTitle">New album</h3>
          <label class="modalField">
            Name
            <input v-model="newAlbumName" placeholder="Album name" @keydown.enter="runTask(onCreate)" />
          </label>
          <label class="modalField">
            Send mode
            <select v-model="newAlbumSendMode" class="selectCompact">
              <option v-for="m in sendModes()" :key="m" :value="m">{{ m }}</option>
            </select>
          </label>
          <label class="modalField">
            Send config (optional)
            <textarea v-model="newAlbumSendConfigJSON" rows="3" class="configTextarea" placeholder='{"batch_size": 5, "ordered": true}'></textarea>
            <span class="mutedInline">{{ SEND_CONFIG_HINT }}</span>
            <span v-if="!isValidJSON(newAlbumSendConfigJSON)" class="configError">Not valid JSON.</span>
          </label>
          <div class="modalActions">
            <button type="button" @click="createOpen = false">Cancel</button>
            <button type="button" class="btnPrimary" :disabled="busy || !newAlbumName.trim() || !isValidJSON(newAlbumSendConfigJSON)" @click="runTask(onCreate)">Create</button>
          </div>
        </div>
      </div>
    </Teleport>

    <Teleport to="body">
      <div v-if="configEditAlbum" class="modalBackdrop" @click.self="configEditAlbum = null">
        <div class="modalPanel" role="dialog" aria-modal="true" aria-labelledby="configEditTitle">
          <h3 id="configEditTitle" class="modalTitle">Settings — {{ configEditAlbum.name }}</h3>
          <label class="modalField">
            Send config
            <textarea v-model="configEditJSON" rows="6" class="configTextarea" placeholder='{"batch_size": 5, "ordered": true}'></textarea>
            <span class="mutedInline">{{ SEND_CONFIG_HINT }}</span>
            <span v-if="configEditError" class="configError">{{ configEditError }}</span>
          </label>
          <div v-if="configEditAlbum.tags !== undefined" class="modalField">
            <span>Tags</span>
            <TagInput
              v-model="configEditTags"
              :suggestions="tagNames"
              :locked="autoOnly(configEditAlbum)"
              locked-title="Given by a sync, from the album's album.json or the automatic tag rules in Settings → Library layout"
              label="Album tags"
            />
            <span class="mutedInline">
              Enter or a comma adds a tag. Delivery rules, album catalogs and the viewer can filter on them.
              <template v-if="autoOnly(configEditAlbum).length"> Dashed tags come from a sync and are set where they come from.</template>
            </span>
          </div>
          <template v-if="configEditAlbum.display !== undefined">
            <div class="modalField">
              <label for="album-display">Viewer display</label>
              <DisplayPicker id="album-display" v-model="configEditDisplay" v-model:valid="configEditDisplayValid" />
            </div>
            <div v-if="attributesInForm && attributesSchema" class="modalField">
              <div class="attrsHead">
                <span>Attributes</span>
                <button type="button" class="btnCompact btnGhost" @click="attributesAsJSON = true">Edit as JSON</button>
              </div>
              <AttributesForm v-model="attributesObject" v-model:valid="attributesFormValid" :schema="attributesSchema" />
            </div>
            <label v-else class="modalField">
              <span class="attrsHead">
                <span>Attributes</span>
                <button v-if="attributesSchema && !attributesError" type="button" class="btnCompact btnGhost" @click.prevent="attributesAsJSON = false">Edit as form</button>
              </span>
              <textarea v-model="configEditAttributes" rows="4" class="configTextarea" placeholder='{"my-plugin": {"key": "value"}}'></textarea>
              <span class="mutedInline">Free-form JSON for the viewer and its plugins, a top-level key per plugin. The bot only stores it.</span>
              <span v-if="attributesError" class="configError">{{ attributesError }}</span>
            </label>
            <AlbumFilesList :key="configEditAlbum.id" :album-id="configEditAlbum.id" />
          </template>
          <div class="modalActions">
            <button type="button" @click="configEditAlbum = null">Cancel</button>
            <button
              type="button"
              class="btnPrimary"
              :disabled="busy || !!attributesError || !configEditDisplayValid || (attributesInForm && !attributesFormValid)"
              @click="runTask(onSaveConfig)"
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </section>
</template>

<style scoped>
/* "10 minutes ago" is not worth two lines. */
.updatedCell {
  white-space: nowrap;
}

/* A long album name should not push Actions off the row. */
.nameCol {
  max-width: 16rem;
}

.nameText {
  display: inline-block;
  max-width: 12rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: bottom;
}

.countCell {
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.mutedInline {
  font-weight: 400;
  color: var(--text-muted);
  font-size: var(--fs-xs);
}

.sendModeSelect {
  min-width: 7rem;
  max-width: 100%;
}

.configTextarea {
  font-family: monospace;
  font-size: var(--fs-sm);
  resize: vertical;
}

.attrsHead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--sp-3);
}

.configError {
  color: var(--danger-text);
  font-size: var(--fs-xs);
}

.tagBar {
  display: flex;
  align-items: baseline;
  gap: var(--sp-3);
  margin: var(--sp-3) 0;
}

.tagBarLabel {
  color: var(--text-muted);
  font-size: var(--fs-xs);
  white-space: nowrap;
}

.rowTags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1);
  margin-top: var(--sp-1);
}

.rowTag {
  padding: 0 var(--sp-2);
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-pill);
  background: var(--accent-soft);
  color: var(--accent-text);
  font-size: var(--fs-2xs);
  line-height: 1.6;
  cursor: pointer;
}

.rowTagAuto {
  border-style: dashed;
  border-color: var(--border-strong);
  background: transparent;
  color: var(--text-muted);
}

.rowTagOn {
  border-color: var(--accent-border);
  border-style: solid;
  color: var(--accent-text);
}

.displayTag {
  display: block;
  color: var(--text-muted);
  font-size: var(--fs-xs);
}

@media (max-width: 760px) {
  .nameCol {
    max-width: none;
  }
}
</style>
