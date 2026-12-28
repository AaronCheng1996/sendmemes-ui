<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRoute, useRouter } from 'vue-router'

import ActionMenu, { type MenuItem } from '../components/ActionMenu.vue'
import PageHeader from '../components/PageHeader.vue'
import PlaceholderHint from '../components/PlaceholderHint.vue'
import RelTime from '../components/RelTime.vue'
import SegmentedControl from '../components/SegmentedControl.vue'
import StateBlock from '../components/StateBlock.vue'
import TagInput from '../components/TagInput.vue'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import { useConfirm } from '../composables/useConfirm'
import { useJobs } from '../composables/useJobs'
import { useToast } from '../composables/useToast'
import {
  createRule,
  deleteRule,
  errorMessage,
  getNextRuns,
  getRule,
  getRulePreview,
  backfillCatalog,
  getSyncSettings,
  isUnsupported,
  listAlbums,
  listAlbumTags,
  testRule,
  updateRule,
} from '../services/adminApi'
import type { DeliveryRule, MessageStyle, NextRuns, RulePreview, TagCount, TriggerType } from '../types/admin'
import { formatInt, formatPercent, plural } from '../utils/format'
import { expand, sampleValues } from '../utils/placeholders'
import {
  blankDraft,
  draftToInput,
  INTERVAL_PRESETS,
  isHexColor,
  isSnowflake,
  isTimed,
  splitPaths,
  toDraft,
  triggers,
  type RuleDraft,
  type Tri,
} from '../utils/rules'
import { needsVideo, sendModeHelp, sendModes } from '../utils/sendModes'
import { useMeta } from '../composables/useMeta'
import { formatWhen } from '../utils/time'

const route = useRoute()
const router = useRouter()
const { pushToast } = useToast()
const { confirm } = useConfirm()
const { start: startJobs } = useJobs()

// ---------------------------------------------------------------- state --

const ruleId = computed(() => (route.params.id ? Number(route.params.id) : null))
const isNew = computed(() => ruleId.value === null)

const loading = ref(true)
const loadError = ref('')
const notFound = ref(false)
const saving = ref(false)
const submitted = ref(false)

const draft = ref<RuleDraft>(blankDraft())
/** The draft as last loaded or saved; "dirty" means the form differs from it. */
const snapshot = ref('')
const saved = ref<DeliveryRule | null>(null)
const dirty = computed(() => JSON.stringify(draft.value) !== snapshot.value)

/** App-wide message defaults, to show what an empty field inherits. */
const defaults = ref<MessageStyle>({})
/** Folder paths that hold albums, offered as one-click scope suggestions. */
const folders = ref<{ path: string; albums: number }[]>([])
/** The tags albums carry, offered the same way. */
const libraryTags = ref<TagCount[]>([])

/** Set when the bot predates this release: no digest, no weighted draw, no
 *  live preview. Detected from the endpoints, so nothing has to be configured. */
const legacyBot = ref(false)
/** Set when a loaded rule carries no send_mode: the bot predates per-rule
 *  post formats and would ignore the field. */
const legacySendMode = ref(false)

function markClean() {
  snapshot.value = JSON.stringify(draft.value)
}

// ----------------------------------------------------------------- load --

async function load() {
  loading.value = true
  loadError.value = ''
  notFound.value = false
  submitted.value = false
  preview.value = null
  previewState.value = 'idle'
  saved.value = null
  try {
    const sourceId = ruleId.value ?? (typeof route.query.from === 'string' ? Number(route.query.from) : null)
    const [rule] = await Promise.all([
      sourceId ? getRule(sourceId) : Promise.resolve(null),
      loadDefaults(),
      loadFolders(),
      loadTags(),
    ])
    if (rule) {
      draft.value = toDraft(rule)
      if (rule.selection === undefined) legacyBot.value = true
      legacySendMode.value = rule.send_mode === undefined
      if (ruleId.value) {
        saved.value = rule
      } else {
        // Duplicate: same settings, a new name, and paused until checked.
        draft.value.name = rule.name ? `${rule.name} (copy)` : ''
        draft.value.enabled = false
      }
    } else {
      draft.value = blankDraft()
    }
    markClean()
    if (ruleId.value) void loadPreview()
  } catch (e) {
    if (e instanceof Error && /not found/i.test(e.message)) notFound.value = true
    else loadError.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}

async function loadDefaults() {
  try {
    defaults.value = (await getSyncSettings()).message_style ?? {}
  } catch {
    defaults.value = {}
  }
}

/** Every ancestor folder of an album, with how many albums sit under it. The
 *  root (shared by every album) is left out: scoping to it scopes to nothing. */
async function loadFolders() {
  try {
    const page = await listAlbums({ limit: 200, sortBy: 'name' })
    const counts = new Map<string, number>()
    for (const a of page.items) {
      const segs = (a.source_path ?? '').split('/').filter(Boolean)
      for (let i = 1; i < segs.length; i++) {
        const p = segs.slice(0, i).join('/')
        counts.set(p, (counts.get(p) ?? 0) + 1)
      }
    }
    const total = page.items.length
    folders.value = [...counts.entries()]
      .filter(([, n]) => n < total || counts.size === 1)
      .map(([path, albums]) => ({ path, albums }))
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, 24)
  } catch {
    folders.value = []
  }
}

async function loadTags() {
  libraryTags.value = await listAlbumTags()
}

onMounted(load)
watch(ruleId, () => void load())

// ------------------------------------------------------------- guarding --

let leaving = false

async function guard(): Promise<boolean> {
  if (!dirty.value || leaving) return true
  return confirm({
    title: 'Discard your changes?',
    message: 'This rule has edits that are not saved yet.',
    confirmLabel: 'Discard',
    cancelLabel: 'Keep editing',
    danger: true,
  })
}

onBeforeRouteLeave(guard)
onBeforeRouteUpdate(guard)

function onBeforeUnload(e: BeforeUnloadEvent) {
  if (dirty.value) e.preventDefault()
}
window.addEventListener('beforeunload', onBeforeUnload)
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))

// ----------------------------------------------------------- validation --

const timed = computed(() => isTimed(draft.value.trigger_type))
const scheduled = computed(() => draft.value.trigger_type === 'scheduled')
const catalog = computed(() => draft.value.trigger_type === 'catalog')
/** A catalog posts every album in scope, so Video — one clip, albums with a
 *  clip only — is not offered there; the bot refuses it too. */
// A catalog posts every album in its scope, so a mode that needs a video
// would leave the albums without one with nothing to post.
const postFormats = computed(() => (catalog.value ? sendModes().filter((m) => !needsVideo(m)) : sendModes()))

const errors = computed(() => {
  const d = draft.value
  const out: Partial<Record<'channel_id' | 'guild_id' | 'send_interval' | 'history_size' | 'color' | 'url', string>> = {}
  if (!d.channel_id.trim()) out.channel_id = 'Required — the channel this rule posts to.'
  else if (!isSnowflake(d.channel_id)) out.channel_id = 'A channel id is digits only. In Discord: right-click the channel → Copy Channel ID.'
  if (d.guild_id.trim() && !isSnowflake(d.guild_id)) out.guild_id = 'A server id is digits only.'
  if (timed.value) {
    if (!d.send_interval.trim()) out.send_interval = 'Required — how often this rule fires.'
    else if (nextRuns.value && !nextRuns.value.valid && nextRunsFor.value === d.send_interval.trim()) out.send_interval = nextRuns.value.error
  }
  if (scheduled.value) {
    const n = Number(d.history_size)
    if (!Number.isInteger(n) || n < 0 || n > 1000) out.history_size = 'A whole number from 0 to 1000.'
  }
  if (d.color.trim() && !isHexColor(d.color)) out.color = 'A hex colour such as #5390ff.'
  if (d.url.trim() && !/^https?:\/\/\S+$/i.test(d.url.trim())) out.url = 'A link starting with https://'
  return out
})

const touched = ref<Set<string>>(new Set())
function touch(field: string) {
  touched.value = new Set(touched.value).add(field)
}
function errorFor(field: keyof typeof errors.value) {
  return submitted.value || touched.value.has(field) ? errors.value[field] : undefined
}

// ------------------------------------------------------ live next runs --

const nextRuns = ref<NextRuns | null>(null)
const nextRunsFor = ref('')
const nextRunsLoading = ref(false)
let nextRunsTimer: ReturnType<typeof setTimeout> | null = null
let nextRunsAbort: AbortController | null = null

function queueNextRuns() {
  if (nextRunsTimer) clearTimeout(nextRunsTimer)
  const interval = draft.value.send_interval.trim()
  if (!timed.value || !interval || legacyBot.value) {
    nextRuns.value = null
    nextRunsFor.value = ''
    return
  }
  nextRunsLoading.value = true
  nextRunsTimer = setTimeout(async () => {
    nextRunsAbort?.abort()
    nextRunsAbort = new AbortController()
    try {
      const res = await getNextRuns(interval, 5, nextRunsAbort.signal)
      nextRuns.value = res
      nextRunsFor.value = interval
    } catch (e) {
      if (isUnsupported(e)) legacyBot.value = true
      else if ((e as Error).name !== 'AbortError') nextRuns.value = null
    } finally {
      nextRunsLoading.value = false
    }
  }, 250)
}

watch(() => [draft.value.trigger_type, draft.value.send_interval, loading.value], queueNextRuns)
onBeforeUnmount(() => {
  if (nextRunsTimer) clearTimeout(nextRunsTimer)
  nextRunsAbort?.abort()
})

// Switching to a digest with the scheduled default still in place: suggest a
// weekly recap rather than one every six hours.
watch(
  () => draft.value.trigger_type,
  (t, prev) => {
    if (t === 'digest' && prev === 'scheduled' && draft.value.send_interval.trim() === '6h') draft.value.send_interval = '0 20 * * 0'
    if (t === 'catalog' && needsVideo(draft.value.send_mode)) draft.value.send_mode = ''
  },
)

// ------------------------------------------------------------- backfill --

const backfilling = ref(false)

async function onBackfill() {
  if (!ruleId.value || !saved.value) return
  const pending = preview.value?.catalog_unposted
  const ok = await confirm({
    title: 'Post the existing albums?',
    message:
      (pending !== undefined ? `${plural(pending, 'album')} in scope ${pending === 1 ? 'has' : 'have'} no post yet. ` : '') +
      'Each gets a post in the forum, oldest first, about one every few seconds and without notifications. Albums that already have a post are left alone.',
    confirmLabel: 'Post them',
  })
  if (!ok) return
  backfilling.value = true
  try {
    await backfillCatalog(ruleId.value)
    pushToast('Catalog backfill queued — it runs in the background', 'info')
    startJobs()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    backfilling.value = false
  }
}

const presets = computed(() => INTERVAL_PRESETS.filter((p) => p.for.includes(draft.value.trigger_type)))

// -------------------------------------------------------------- preview --

const preview = ref<RulePreview | null>(null)
const previewState = ref<'idle' | 'loading' | 'ok' | 'error' | 'unsupported'>('idle')
const previewError = ref('')

async function loadPreview() {
  if (!ruleId.value) return
  previewState.value = 'loading'
  try {
    preview.value = await getRulePreview(ruleId.value, 5)
    previewState.value = 'ok'
  } catch (e) {
    if (isUnsupported(e)) {
      legacyBot.value = true
      previewState.value = 'unsupported'
    } else {
      previewError.value = errorMessage(e)
      previewState.value = 'error'
    }
  }
}

const maxProbability = computed(() => Math.max(0, ...(preview.value?.candidates ?? []).map((c) => c.probability)))

// ------------------------------------------------------------- scope UI --

const scopeOptions = [
  { value: 'all' as const, label: 'All albums' },
  { value: 'include' as const, label: 'Only these folders' },
  { value: 'exclude' as const, label: 'All except these' },
]

const currentPaths = computed(() => new Set(splitPaths(draft.value.album_paths).map((p) => p.toLowerCase())))

const tagScopeOptions = [
  { value: 'all' as const, label: 'Any tags' },
  { value: 'include' as const, label: 'Tagged with' },
  { value: 'exclude' as const, label: 'Not tagged with' },
]

const currentTags = computed(() => new Set(draft.value.album_tags.map((t) => t.toLowerCase())))
const tagNames = computed(() => libraryTags.value.map((t) => t.tag))

function toggleTag(tag: string) {
  const l = tag.toLowerCase()
  const tags = draft.value.album_tags
  draft.value.album_tags = tags.some((t) => t.toLowerCase() === l) ? tags.filter((t) => t.toLowerCase() !== l) : [...tags, tag]
}

function togglePath(path: string) {
  const paths = splitPaths(draft.value.album_paths)
  const i = paths.findIndex((p) => p.toLowerCase() === path.toLowerCase())
  if (i >= 0) paths.splice(i, 1)
  else paths.push(path)
  draft.value.album_paths = paths.join('\n')
}

// ------------------------------------------------------- message editing --

const formatOptions: { value: Tri; label: string }[] = [
  { value: 'inherit', label: 'App default' },
  { value: 'on', label: 'Embed' },
  { value: 'off', label: 'Plain text' },
]

const meta = useMeta()
const selectionOptions = computed(() =>
  meta.value.selections.map((s) => ({ value: s.selection, label: s.label, title: s.help })),
)

type TextField = 'title' | 'body' | 'footer' | 'author'
const fieldRefs: Partial<Record<TextField, HTMLInputElement | HTMLTextAreaElement | null>> = {}
const lastField = ref<TextField>('body')

function setFieldRef(name: TextField, el: unknown) {
  fieldRefs[name] = el as HTMLInputElement | HTMLTextAreaElement | null
}

/** Put a placeholder at the cursor of the text field last focused. */
async function insertToken(token: string) {
  const name = lastField.value
  const el = fieldRefs[name]
  const value = draft.value[name]
  const start = el?.selectionStart ?? value.length
  const end = el?.selectionEnd ?? value.length
  draft.value[name] = value.slice(0, start) + token + value.slice(end)
  await nextTick()
  if (el) {
    el.focus()
    const pos = start + token.length
    el.setSelectionRange(pos, pos)
  }
}

const effectiveEmbed = computed(() => {
  if (draft.value.use_embed !== 'inherit') return draft.value.use_embed === 'on'
  return defaults.value.use_embed !== false
})

const DEFAULT_TITLES: Record<TriggerType, string> = {
  scheduled: '{album}',
  catalog: '{album}',
  new_album: '{album}',
  new_files: '{album}',
  digest: '📰 Digest · {period}',
}

const messagePreview = computed(() => {
  const d = draft.value
  const values = sampleValues(d.name)
  const title = d.title || defaults.value.title || (effectiveEmbed.value || d.trigger_type === 'digest' ? DEFAULT_TITLES[d.trigger_type] : '')
  const body = d.body || defaults.value.body || ''
  return {
    embed: effectiveEmbed.value,
    title: expand(title, d.trigger_type, values),
    body: body ? expand(body, d.trigger_type, values) : '',
    builtInBody: !body,
    color: isHexColor(d.color) ? `#${d.color.trim().replace(/^#/, '')}` : isHexColor(defaults.value.color ?? '') ? defaults.value.color : undefined,
    footer: d.footer ? expand(d.footer, d.trigger_type, values) : '',
    author: d.author ? expand(d.author, d.trigger_type, values) : '',
  }
})

// --------------------------------------------------------------- actions --

async function save() {
  submitted.value = true
  const firstError = Object.keys(errors.value)[0]
  if (firstError) {
    await nextTick()
    document.querySelector<HTMLElement>(`[name="${firstError}"]`)?.focus()
    return
  }
  saving.value = true
  try {
    const input = draftToInput(draft.value)
    if (isNew.value) {
      const created = await createRule(input)
      markClean()
      pushToast('Rule created', 'success')
      leaving = true
      await router.replace(`/schedule/${created.id}`)
      leaving = false
    } else if (ruleId.value) {
      saved.value = await updateRule(ruleId.value, input)
      draft.value = toDraft(saved.value)
      markClean()
      submitted.value = false
      pushToast('Rule saved', 'success')
      void loadPreview()
    }
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    saving.value = false
  }
}

async function onTest() {
  if (!ruleId.value) return
  try {
    await testRule(ruleId.value)
    pushToast('Test post queued — it runs in the background', 'info')
    startJobs()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  }
}

async function onDelete() {
  if (!ruleId.value) return
  const name = saved.value?.name || `Rule #${ruleId.value}`
  const ok = await confirm({
    title: `Delete ${name}?`,
    message: 'It stops posting right away. This cannot be undone — pausing it keeps the settings instead.',
    confirmLabel: 'Delete rule',
    danger: true,
  })
  if (!ok) return
  try {
    await deleteRule(ruleId.value)
    pushToast(`${name} deleted`, 'success')
    leaving = true
    await router.replace('/schedule')
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  }
}

const menu = computed<MenuItem[]>(() => [
  { label: 'Duplicate', onSelect: () => router.push({ path: '/schedule/new', query: { from: String(ruleId.value) } }) },
  { label: 'Delete…', danger: true, separated: true, onSelect: () => void onDelete() },
])

const pageTitle = computed(() => {
  if (isNew.value) return route.query.from ? 'Duplicate rule' : 'New rule'
  return saved.value?.name || (ruleId.value ? `Rule #${ruleId.value}` : 'Rule')
})

function onKeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault()
    if (!saving.value) void save()
  }
}
window.addEventListener('keydown', onKeydown)
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <PageHeader :title="pageTitle" :back="{ to: '/schedule', label: 'Schedule' }">
    <template #description>
      <template v-if="isNew">Pick what triggers the rule, where it posts and how the post looks.</template>
      <template v-else-if="saved">
        Rule #{{ saved.id }}
        <template v-if="saved.updated_at"> · saved <RelTime :value="saved.updated_at" /></template>
        <span v-if="dirty" class="badge badgeWarn unsavedBadge">unsaved changes</span>
      </template>
    </template>
    <template v-if="!loading && !loadError && !notFound" #actions>
      <button v-if="!isNew" type="button" class="btnCompact" :disabled="dirty" :title="dirty ? 'Save first — a test uses the saved rule' : 'Post a [TEST] message using this rule'" @click="onTest">
        Send test
      </button>
      <ActionMenu v-if="!isNew" :items="menu" label="More actions for this rule" />
      <button type="button" class="btnCompact btnPrimary" :disabled="saving || (!dirty && !isNew)" @click="save">
        <span v-if="saving" class="btnSpinner" aria-hidden="true"></span>
        {{ isNew ? 'Create rule' : 'Save' }}
      </button>
    </template>
  </PageHeader>

  <section v-if="loading" class="panel"><StateBlock kind="loading" title="Loading the rule…" /></section>
  <section v-else-if="notFound" class="panel">
    <StateBlock kind="empty" title="Rule not found">
      It may have been deleted. <RouterLink to="/schedule">Back to the schedule</RouterLink>.
    </StateBlock>
  </section>
  <section v-else-if="loadError" class="panel"><StateBlock kind="error" title="Could not load the rule" :message="loadError" @retry="load" /></section>

  <form v-else class="editorLayout" novalidate @submit.prevent="save">
    <div class="editorMain">
      <p v-if="submitted && Object.keys(errors).length" class="notice noticeDanger" role="alert">
        Some fields need attention before this rule can be saved.
      </p>

      <!-- Trigger ------------------------------------------------------- -->
      <section class="panel">
        <fieldset>
          <legend class="panelTitle">What triggers it</legend>
          <div class="triggerGrid">
            <label
              v-for="t in triggers()"
              :key="t.value"
              class="triggerCard"
              :class="{ checked: draft.trigger_type === t.value, disabled: t.value === 'digest' && legacyBot && draft.trigger_type !== 'digest' }"
            >
              <input v-model="draft.trigger_type" type="radio" name="trigger_type" :value="t.value" :disabled="t.value === 'digest' && legacyBot && draft.trigger_type !== 'digest'" />
              <span class="triggerName">{{ t.label }}</span>
              <span class="triggerDesc">{{ t.description }}</span>
              <span v-if="t.value === 'digest' && legacyBot" class="triggerDesc textDanger">Needs a newer bot.</span>
            </label>
          </div>
        </fieldset>
      </section>

      <!-- Where --------------------------------------------------------- -->
      <section class="panel">
        <h2 class="panelTitle panelTitleSpaced">Where it posts</h2>
        <div class="fieldRow">
          <label class="field">
            Channel ID
            <input
              v-model="draft.channel_id"
              name="channel_id"
              inputmode="numeric"
              autocomplete="off"
              placeholder="e.g. 1123456789012345678"
              :aria-invalid="errorFor('channel_id') ? 'true' : undefined"
              @blur="touch('channel_id')"
            />
            <span v-if="errorFor('channel_id')" class="fieldError">{{ errorFor('channel_id') }}</span>
            <span v-else-if="catalog" class="fieldHint">
              A forum or media channel. Each album gets a post named after it, tagged with the forum’s tags that are named after one of its folders.
            </span>
            <span v-else class="fieldHint">Discord: Developer Mode on, right-click the channel → Copy Channel ID.</span>
          </label>
          <label class="field">
            <span>Name <span class="fieldOptional">(optional)</span></span>
            <input v-model="draft.name" name="name" placeholder="e.g. Daily memes" />
            <span class="fieldHint">Shown here and as <code>{rule}</code> in captions.</span>
          </label>
          <label class="field">
            <span>Server ID <span class="fieldOptional">(optional)</span></span>
            <input
              v-model="draft.guild_id"
              name="guild_id"
              inputmode="numeric"
              autocomplete="off"
              :aria-invalid="errorFor('guild_id') ? 'true' : undefined"
              @blur="touch('guild_id')"
            />
            <span v-if="errorFor('guild_id')" class="fieldError">{{ errorFor('guild_id') }}</span>
          </label>
          <div class="field">
            Status
            <ToggleSwitch v-model="draft.enabled" :label="draft.enabled ? 'Enabled — posts on its trigger' : 'Paused — keeps its settings, posts nothing'" />
          </div>
        </div>
      </section>

      <!-- When ---------------------------------------------------------- -->
      <section v-if="timed" class="panel">
        <h2 class="panelTitle panelTitleSpaced">When it runs</h2>
        <label class="field">
          Interval
          <input
            v-model="draft.send_interval"
            name="send_interval"
            class="mono"
            autocomplete="off"
            spellcheck="false"
            placeholder="6h, 90m or a cron line such as 0 9 * * *"
            :aria-invalid="errorFor('send_interval') ? 'true' : undefined"
            aria-describedby="intervalHelp"
            @blur="touch('send_interval')"
          />
          <span class="chips" aria-label="Common intervals">
            <button
              v-for="p in presets"
              :key="p.value"
              type="button"
              class="chip"
              :class="{ selected: draft.send_interval.trim() === p.value }"
              :title="p.value"
              @click="draft.send_interval = p.value"
            >
              {{ p.label }}
            </button>
          </span>
          <span v-if="errorFor('send_interval')" class="fieldError" role="alert">{{ errorFor('send_interval') }}</span>
          <span v-else-if="nextRuns?.valid && nextRunsFor === draft.send_interval.trim()" class="fieldHint intervalOk">
            ✓ {{ nextRuns.description }}
          </span>
          <span id="intervalHelp" class="fieldHint">
            A duration (6h, 90m) counts from when the bot starts the rule; a cron line (minute hour day month weekday) runs on the clock.
          </span>
        </label>

        <div v-if="scheduled" class="fieldRow">
          <div class="field">
            How the album is picked
            <SegmentedControl v-model="draft.selection" :options="selectionOptions" label="Album selection" :disabled="legacyBot" />
            <span v-if="legacyBot" class="fieldHint textDanger">This bot always draws uniformly — weighted selection needs a newer version.</span>
            <span v-else-if="draft.selection === 'rating'" class="fieldHint">
              Each album weighs 1 + its rating (negative counts as 0): a 9-rated album is ten times as likely as an unrated one.
            </span>
            <span v-else class="fieldHint">Every eligible album is equally likely.</span>
          </div>
          <label class="field">
            Skip recently sent
            <input
              v-model.number="draft.history_size"
              name="history_size"
              type="number"
              min="0"
              max="1000"
              class="historyInput"
              :aria-invalid="errorFor('history_size') ? 'true' : undefined"
              @blur="touch('history_size')"
            />
            <span v-if="errorFor('history_size')" class="fieldError">{{ errorFor('history_size') }}</span>
            <span v-else class="fieldHint">
              The draw skips the {{ draft.history_size || 0 }} album{{ Number(draft.history_size) === 1 ? '' : 's' }} sent most recently. 0 allows repeats.
            </span>
          </label>
        </div>

        <label v-if="scheduled || catalog" class="field">
          Post format
          <select v-model="draft.send_mode" name="send_mode" class="selectCompact sendModeSelect" :disabled="legacySendMode">
            <option value="">Each album’s own mode</option>
            <option v-for="m in postFormats" :key="m" :value="m">{{ m }} — {{ sendModeHelp(m) }}</option>
          </select>
          <span v-if="legacySendMode" class="fieldHint textDanger">This bot posts every album in its own mode — a per-rule format needs a newer version.</span>
          <span v-else-if="catalog" class="fieldHint">
            The shape of each post’s first message, which the forum’s gallery view shows. Random shows the cover and a sample; the Full album button below it posts the rest into the post.
          </span>
          <span v-else-if="!draft.send_mode" class="fieldHint">Every album posts the way its own send mode says (set on the Albums page).</span>
          <span v-else-if="draft.send_mode === 'Video'" class="fieldHint">
            Every post is one video. Only albums that hold a video are drawn, so a send never lands on an album with nothing to post.
          </span>
          <span v-else class="fieldHint">
            Every post from this rule is {{ draft.send_mode }}, whatever the album is set to. Each album’s batch size, caption and NSFW setting still apply.
          </span>
        </label>
      </section>

      <!-- Albums -------------------------------------------------------- -->
      <section class="panel">
        <h2 class="panelTitle panelTitleSpaced">Which albums</h2>
        <div class="field">
          <SegmentedControl v-model="draft.album_filter_mode" :options="scopeOptions" label="Album scope" />
          <span v-if="draft.trigger_type === 'digest'" class="fieldHint">A digest only counts albums inside this scope.</span>
          <span v-else-if="catalog" class="fieldHint">Only albums inside this scope get a post.</span>
        </div>
        <template v-if="draft.album_filter_mode !== 'all'">
          <label class="field">
            Folder paths
            <textarea v-model="draft.album_paths" name="album_paths" rows="3" class="mono" spellcheck="false" placeholder="media/Crawler"></textarea>
            <span class="fieldHint">
              One per line, from the synced root. A path covers that folder and everything under it, so a growing subtree stays covered.
              <template v-if="!splitPaths(draft.album_paths).length"> With no paths the rule covers every album.</template>
            </span>
          </label>
          <div v-if="folders.length" class="field">
            Folders in the library
            <span class="chips">
              <button
                v-for="f in folders"
                :key="f.path"
                type="button"
                class="chip"
                :class="{ selected: currentPaths.has(f.path.toLowerCase()) }"
                :aria-pressed="currentPaths.has(f.path.toLowerCase())"
                :title="`${f.path} — ${plural(f.albums, 'album')}`"
                @click="togglePath(f.path)"
              >
                {{ f.path.split('/').slice(1).join('/') || f.path }} · {{ f.albums }}
              </button>
            </span>
          </div>
        </template>
        <div class="field">
          Tags
          <SegmentedControl v-model="draft.tag_filter_mode" :options="tagScopeOptions" label="Tag scope" />
          <span class="fieldHint">
            An album's own tags and the ones a sync gives it both count. An album must pass the folder scope and the tag scope.
          </span>
        </div>
        <template v-if="draft.tag_filter_mode !== 'all'">
          <div class="field">
            {{ draft.tag_filter_mode === 'include' ? 'Albums carrying any of' : 'Albums carrying none of' }}
            <TagInput v-model="draft.album_tags" :suggestions="tagNames" label="Tags of the scope" />
            <span v-if="!draft.album_tags.length" class="fieldHint">With no tags the rule covers albums of any tag.</span>
          </div>
          <div v-if="libraryTags.length" class="field">
            Tags in the library
            <span class="chips">
              <button
                v-for="t in libraryTags.slice(0, 40)"
                :key="t.tag"
                type="button"
                class="chip"
                :class="{ selected: currentTags.has(t.tag.toLowerCase()) }"
                :aria-pressed="currentTags.has(t.tag.toLowerCase())"
                :title="plural(t.albums, 'album')"
                @click="toggleTag(t.tag)"
              >
                {{ t.tag }} · {{ t.albums }}
              </button>
            </span>
          </div>
        </template>
      </section>

      <!-- Message ------------------------------------------------------- -->
      <section class="panel">
        <h2 class="panelTitle panelTitleSpaced">How the post looks</h2>
        <p class="panelDesc messageIntro">
          Empty fields inherit the app defaults (Settings); an album's own config overrides both.
        </p>
        <div class="field">
          Format
          <SegmentedControl v-model="draft.use_embed" :options="formatOptions" label="Message format" />
        </div>
        <label class="field">
          <span>Title <span class="fieldOptional">(optional)</span></span>
          <input
            :ref="(el) => setFieldRef('title', el)"
            v-model="draft.title"
            name="title"
            :placeholder="defaults.title ? `inherits: ${defaults.title}` : draft.trigger_type === 'digest' ? 'default: 📰 Digest · {period}' : 'e.g. 📢 {album}'"
            @focus="lastField = 'title'"
          />
        </label>
        <label class="field">
          <span>Body <span class="fieldOptional">(optional)</span></span>
          <textarea
            :ref="(el) => setFieldRef('body', el)"
            v-model="draft.body"
            name="body"
            rows="4"
            :placeholder="defaults.body ? `inherits: ${defaults.body}` : draft.trigger_type === 'digest' ? 'default: what arrived, new albums, top albums, library size' : 'e.g. {album} — {shown} of {album_total}, rated {rating}'"
            @focus="lastField = 'body'"
          ></textarea>
        </label>
        <PlaceholderHint :trigger="draft.trigger_type" insertable @insert="insertToken" />

        <details v-if="draft.use_embed !== 'off'" class="embedOptions">
          <summary>Embed options</summary>
          <div class="fieldRow embedGrid">
            <label class="field">
              Colour
              <span class="colorRow">
                <input
                  v-model="draft.color"
                  name="color"
                  placeholder="#5390ff"
                  autocomplete="off"
                  :aria-invalid="errorFor('color') ? 'true' : undefined"
                  @blur="touch('color')"
                />
                <span
                  class="colorSwatch"
                  :style="isHexColor(draft.color) ? { background: `#${draft.color.trim().replace(/^#/, '')}` } : undefined"
                  aria-hidden="true"
                ></span>
              </span>
              <span v-if="errorFor('color')" class="fieldError">{{ errorFor('color') }}</span>
              <span v-else class="fieldHint">Empty: the colour of the album's send mode.</span>
            </label>
            <label class="field">
              Link URL
              <input v-model="draft.url" name="url" placeholder="https://…" :aria-invalid="errorFor('url') ? 'true' : undefined" @blur="touch('url')" />
              <span v-if="errorFor('url')" class="fieldError">{{ errorFor('url') }}</span>
              <span v-else class="fieldHint">Makes the title a link.</span>
            </label>
            <label class="field">
              Footer
              <input :ref="(el) => setFieldRef('footer', el)" v-model="draft.footer" name="footer" placeholder="default: album #12 · Random" @focus="lastField = 'footer'" />
            </label>
            <label class="field">
              Author
              <input :ref="(el) => setFieldRef('author', el)" v-model="draft.author" name="author" placeholder="small line above the title" @focus="lastField = 'author'" />
            </label>
            <label class="field">
              Large image
              <select v-model="draft.show_image" class="selectCompact">
                <option value="inherit">Inherit</option>
                <option value="on">Show</option>
                <option value="off">Hide</option>
              </select>
            </label>
            <label class="field">
              Thumbnail
              <select v-model="draft.show_thumbnail" class="selectCompact">
                <option value="inherit">Inherit</option>
                <option value="on">Show</option>
                <option value="off">Hide</option>
              </select>
            </label>
            <label class="field">
              Timestamp
              <select v-model="draft.show_timestamp" class="selectCompact">
                <option value="inherit">Inherit</option>
                <option value="on">Show</option>
                <option value="off">Hide</option>
              </select>
            </label>
          </div>
        </details>

        <div class="msgPreviewWrap">
          <p class="msgPreviewLabel">Preview with sample values</p>
          <div class="msgPreview" :class="{ msgEmbed: messagePreview.embed }" :style="messagePreview.embed && messagePreview.color ? { borderLeftColor: messagePreview.color } : undefined">
            <p v-if="messagePreview.embed && messagePreview.author" class="msgAuthor">{{ messagePreview.author }}</p>
            <p v-if="messagePreview.title" class="msgTitle">{{ messagePreview.title }}</p>
            <p v-if="messagePreview.body" class="msgBody">{{ messagePreview.body }}</p>
            <p v-else class="msgBody msgBuiltIn">The bot's built-in text for this kind of post.</p>
            <p v-if="messagePreview.embed && messagePreview.footer" class="msgFooter">{{ messagePreview.footer }}</p>
          </div>
        </div>
      </section>

      <div class="editorFooter">
        <RouterLink to="/schedule" class="btn btnCompact">Cancel</RouterLink>
        <button type="submit" class="btnCompact btnPrimary" :disabled="saving || (!dirty && !isNew)">
          <span v-if="saving" class="btnSpinner" aria-hidden="true"></span>
          {{ isNew ? 'Create rule' : dirty ? 'Save changes' : 'Saved' }}
        </button>
      </div>
    </div>

    <!-- Aside: what the rule will do ------------------------------------ -->
    <aside class="editorAside" aria-label="What this rule will do">
      <section v-if="timed" class="panel">
        <h2 class="panelTitle panelTitleSpaced">Next runs</h2>
        <p v-if="legacyBot" class="small muted">
          Live preview needs a newer bot.
          <template v-if="saved?.schedule_description">Saved schedule: {{ saved.schedule_description }}<template v-if="saved.next_run_at">, next <RelTime :value="saved.next_run_at" /></template>.</template>
        </p>
        <p v-else-if="!draft.send_interval.trim()" class="small muted">Enter an interval to see when it fires.</p>
        <p v-else-if="nextRuns && !nextRuns.valid" class="small textDanger">Not a valid interval yet.</p>
        <ol v-else-if="nextRuns?.next_runs.length" class="runList" :class="{ stale: nextRunsLoading }" aria-live="polite">
          <li v-for="t in nextRuns.next_runs" :key="t">
            <span>{{ formatWhen(t) }}</span>
            <RelTime class="itemMeta" :value="t" />
          </li>
        </ol>
        <p v-else-if="nextRunsLoading" class="small muted">Working it out…</p>
        <p v-if="!draft.enabled && !legacyBot" class="small muted pausedNote">Paused — it will not actually run until enabled.</p>
      </section>

      <section class="panel">
        <h2 class="panelTitle panelTitleSpaced">{{ scheduled ? 'Next draw' : catalog ? 'Catalog' : 'Scope' }}</h2>
        <p v-if="isNew" class="small muted">Save the rule to see which albums it covers{{ scheduled ? ' and how likely each one is' : '' }}.</p>
        <StateBlock v-else-if="previewState === 'loading' && !preview" kind="loading" compact />
        <StateBlock v-else-if="previewState === 'unsupported'" kind="unsupported" compact message="The draw preview needs a newer bot." />
        <StateBlock v-else-if="previewState === 'error'" kind="error" compact :message="previewError" @retry="loadPreview" />
        <template v-else-if="preview">
          <p v-if="dirty" class="small muted">Shows the saved rule — save to see your changes.</p>
          <template v-if="preview.trigger_type === 'scheduled'">
            <p class="drawSummary">
              <strong>{{ formatInt(preview.eligible_albums) }}</strong> of {{ plural(preview.albums_in_scope, 'album') }}
              {{ saved?.send_mode === 'Video' ? 'with a video' : 'in scope' }} can be picked;
              {{ formatInt(preview.recent.length) }} sent recently {{ preview.recent.length === 1 ? 'is' : 'are' }} skipped.
            </p>
            <p v-if="preview.eligible_albums === 0 && preview.candidates.length" class="notice noticeWarn">
              Every album in scope was sent recently, so the next draw falls back to the whole scope.
            </p>
            <ul v-if="preview.candidates.length" class="meterList candidateList">
              <li v-for="c in preview.candidates" :key="c.album_id" class="meterRow candRow" :title="`${c.album_name}: rating ${c.positive_rating}, ${c.media_count} files`">
                <span class="meterName">{{ c.album_name }}</span>
                <span class="meterTrack" aria-hidden="true"><span class="meterFill" :style="{ width: `${maxProbability ? (c.probability / maxProbability) * 100 : 0}%` }"></span></span>
                <span class="meterValue"><strong>{{ formatPercent(c.probability) }}</strong></span>
              </li>
            </ul>
            <p v-else-if="saved?.send_mode === 'Video'" class="small muted">No album in scope holds a video, so this rule has nothing to post.</p>
            <p v-else class="small muted">No album in scope can be sent — check the folder paths.</p>
            <p v-if="preview.candidates.length >= 20" class="small muted">The 20 most likely are shown.</p>
            <details v-if="preview.recent.length" class="recentList">
              <summary>Skipped — sent recently ({{ preview.recent.length }})</summary>
              <ol>
                <li v-for="r in preview.recent" :key="r.album_id">
                  <span>{{ r.album_name }}</span>
                  <RelTime class="itemMeta" :value="r.last_sent_at" />
                </li>
              </ol>
            </details>
          </template>
          <p v-else-if="preview.trigger_type === 'digest'" class="drawSummary">
            Recaps what arrives in <strong>{{ plural(preview.albums_in_scope, 'album') }}</strong>.
          </p>
          <template v-else-if="preview.trigger_type === 'catalog'">
            <p class="drawSummary">
              Keeps a post for each of <strong>{{ plural(preview.albums_in_scope, 'album') }}</strong>.
              <template v-if="preview.catalog_unposted !== undefined">
                <strong>{{ formatInt(preview.catalog_unposted) }}</strong> with files {{ preview.catalog_unposted === 1 ? 'has' : 'have' }} no post yet.
              </template>
            </p>
            <p class="small muted">New albums get a post at the next sync; albums from before the rule need a backfill.</p>
            <button
              type="button"
              class="btnCompact"
              :disabled="backfilling || dirty || preview.catalog_unposted === 0"
              :title="dirty ? 'Save the rule first' : 'Post every album in scope that has no post yet'"
              @click="onBackfill"
            >
              Post existing albums
            </button>
          </template>
          <p v-else class="drawSummary">
            Posts when a sync finds new content in <strong>{{ plural(preview.albums_in_scope, 'album') }}</strong>.
          </p>
        </template>
      </section>
    </aside>
  </form>
</template>

<style scoped>
.editorLayout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(16rem, 22rem);
  gap: 0 var(--sp-6);
  align-items: start;
}

.editorAside {
  position: sticky;
  top: calc(var(--size-brand) + 2 * var(--sp-4) + var(--sp-6));
}

.panelTitleSpaced {
  margin-bottom: var(--sp-5);
}

legend.panelTitle {
  margin-bottom: var(--sp-5);
}

.unsavedBadge {
  margin-left: var(--sp-2);
}

.triggerGrid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--sp-3);
}

.triggerCard {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  padding: var(--sp-4) var(--sp-5);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--field-bg);
  cursor: pointer;
}

.triggerCard input {
  position: absolute;
  opacity: 0;
  inset: 0;
  margin: 0;
  cursor: pointer;
}

.triggerCard:hover {
  border-color: var(--accent-hover);
}

.triggerCard.checked {
  border-color: var(--accent-border);
  background: var(--accent-soft);
  box-shadow: 0 0 0 1px var(--accent-border);
}

.triggerCard.disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.triggerCard:has(input:focus-visible) {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

.triggerName {
  font-weight: 600;
  color: var(--text-strong);
  font-size: var(--fs-md);
}

.triggerDesc {
  font-size: var(--fs-xs);
  color: var(--text-muted);
  line-height: 1.4;
}

.intervalOk {
  color: var(--created-text);
}

.historyInput {
  max-width: 8rem;
}

.sendModeSelect {
  max-width: 28rem;
}

.messageIntro {
  margin: calc(-1 * var(--sp-3)) 0 var(--sp-5);
}

.embedOptions {
  margin: var(--sp-6) 0 0;
  font-size: var(--fs-md);
}

.embedOptions summary {
  cursor: pointer;
  color: var(--text-label);
  font-weight: 600;
  margin-bottom: var(--sp-5);
  width: max-content;
}

.colorRow {
  display: flex;
  gap: var(--sp-3);
  align-items: center;
}

.colorRow input {
  flex: 1 1 auto;
  min-width: 0;
  font-weight: 400;
}

.colorSwatch {
  flex: 0 0 auto;
  width: var(--size-icon-btn);
  height: var(--size-icon-btn);
  border-radius: var(--radius-sm);
  border: 1px dashed var(--border-strong);
}

/* A rough Discord-like rendering: enough to read the wording, not a mock-up. */
.msgPreviewWrap {
  margin-top: var(--sp-6);
}

.msgPreviewLabel {
  margin: 0 0 var(--sp-2);
  font-size: var(--fs-xs);
  color: var(--text-muted);
}

.msgPreview {
  padding: var(--sp-4) var(--sp-5);
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
  border: 1px solid var(--border-subtle);
  font-size: var(--fs-md);
  line-height: 1.45;
}

.msgPreview.msgEmbed {
  border-left: 4px solid var(--accent-from);
}

.msgPreview p {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.msgAuthor {
  font-size: var(--fs-xs);
  color: var(--text-soft);
  margin-bottom: var(--sp-1) !important;
}

.msgTitle {
  font-weight: 700;
  color: var(--text-strong);
  margin-bottom: var(--sp-1) !important;
}

.msgBody {
  color: var(--text-soft);
}

.msgBuiltIn {
  font-style: italic;
  color: var(--text-muted);
}

.msgFooter {
  margin-top: var(--sp-3) !important;
  font-size: var(--fs-xs);
  color: var(--text-muted);
}

.editorFooter {
  display: flex;
  justify-content: flex-end;
  gap: var(--sp-3);
  margin-bottom: var(--sp-6);
}

.runList,
.recentList ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  font-size: var(--fs-md);
}

.runList li,
.recentList li {
  display: flex;
  justify-content: space-between;
  gap: var(--sp-3);
  min-width: 0;
}

.runList.stale {
  opacity: 0.6;
}

.pausedNote {
  margin: var(--sp-4) 0 0;
}

.drawSummary {
  margin: 0 0 var(--sp-5);
  font-size: var(--fs-md);
  color: var(--text-soft);
  line-height: 1.5;
}

.candidateList {
  gap: var(--sp-3);
}

.candRow {
  grid-template-columns: minmax(0, 7rem) 1fr auto;
  font-size: var(--fs-sm);
}

.recentList {
  margin-top: var(--sp-5);
  font-size: var(--fs-sm);
}

.recentList summary {
  cursor: pointer;
  color: var(--text-label);
  margin-bottom: var(--sp-3);
}

@media (max-width: 1100px) {
  .editorLayout {
    grid-template-columns: 1fr;
  }

  .editorAside {
    position: static;
  }

  .triggerGrid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 560px) {
  .editorFooter {
    position: sticky;
    bottom: 0;
    margin: 0 calc(-1 * var(--sp-4)) var(--sp-6);
    padding: var(--sp-4);
    background: var(--topbar-bg);
    border-top: 1px solid var(--border-subtle);
    backdrop-filter: blur(12px);
  }

  .editorFooter > * {
    flex: 1 1 0;
  }
}
</style>
