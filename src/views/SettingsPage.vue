<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import { useConfirm } from '../composables/useConfirm'
import { useConnection } from '../composables/useConnection'
import { setOptions } from '../composables/useOptions'
import { useJobs } from '../composables/useJobs'
import { useToast } from '../composables/useToast'
import {
  errorMessage,
  getAlertSettings,
  getOptions,
  patchOptions,
  getImageTextStatus,
  getIngestKeyStatus,
  getSyncSettings,
  isUnsupported,
  putAlertSettings,
  putIngestKey,
  putMessageDefaults,
  putSyncSettings,
  resetImageText,
  sendTestAlert,
  triggerSyncNow,
} from '../services/adminApi'
import AnnotationsPanel from '../components/AnnotationsPanel.vue'
import ApiKeysPanel from '../components/ApiKeysPanel.vue'
import AutoTagsPanel from '../components/AutoTagsPanel.vue'
import CustomCommandsPanel from '../components/CustomCommandsPanel.vue'
import LibraryLayoutPanel from '../components/LibraryLayoutPanel.vue'
import PageHeader from '../components/PageHeader.vue'
import PlaceholderHint from '../components/PlaceholderHint.vue'
import RelTime from '../components/RelTime.vue'
import StateBlock from '../components/StateBlock.vue'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import ViewerExtensionsPanel from '../components/ViewerExtensionsPanel.vue'
import WebhooksPanel from '../components/WebhooksPanel.vue'
import type { AlertSettings, ImageTextResetScope, ImageTextStatus } from '../types/admin'
import { formatInt, formatPercent, plural } from '../utils/format'
import { isSnowflake } from '../utils/rules'

const router = useRouter()
const { confirm } = useConfirm()
const { pushToast } = useToast()
const { start: startJobs } = useJobs()
const {
  apiBase,
  adminKey,
  normalizedBase,
  clearSessionKey,
  setSessionKey,
  probeHealth,
  probeAdminAuth,
} = useConnection()

const busy = ref(false)
const health = ref<'unknown' | 'ok' | 'fail'>('unknown')
const newKey = ref('')

// The ingest credential is write-only: the server reports whether one is in
// force and takes a replacement, but never hands the value back.
const ingestConfigured = ref<boolean | null>(null)
const newIngestKey = ref('')

async function loadIngestStatus() {
  try {
    ingestConfigured.value = (await getIngestKeyStatus()).configured
  } catch {
    ingestConfigured.value = null
  }
}

async function saveIngestKey() {
  busy.value = true
  try {
    ingestConfigured.value = (await putIngestKey(newIngestKey.value.trim())).configured
    newIngestKey.value = ''
    pushToast(ingestConfigured.value ? 'Ingest key saved' : 'Ingest key cleared', 'success')
  } catch (e) {
    pushToast(e instanceof Error ? e.message : 'Could not save the ingest key', 'error')
  } finally {
    busy.value = false
  }
}

watch(
  adminKey,
  () => {
    newKey.value = ''
  },
  { immediate: true },
)

async function checkHealth() {
  busy.value = true
  try {
    const ok = await probeHealth(apiBase.value)
    health.value = ok ? 'ok' : 'fail'
    if (!ok) pushToast('Health check failed', 'error')
  } catch {
    health.value = 'fail'
    pushToast('Health check failed: network error', 'error')
  } finally {
    busy.value = false
  }
}

async function testAdmin() {
  busy.value = true
  try {
    await probeAdminAuth(apiBase.value, adminKey.value)
    pushToast('Admin key is valid', 'success')
  } catch (e) {
    pushToast((e as Error).message, 'error')
  } finally {
    busy.value = false
  }
}

async function saveNewKey() {
  const k = newKey.value.trim()
  if (!k) {
    pushToast('Enter a new key to replace the current one', 'error')
    return
  }
  busy.value = true
  try {
    await probeAdminAuth(apiBase.value, k)
    setSessionKey(k)
    newKey.value = ''
    pushToast('API key updated for this session', 'success')
  } catch (e) {
    pushToast((e as Error).message, 'error')
  } finally {
    busy.value = false
  }
}

function logout() {
  clearSessionKey()
  pushToast('Signed out', 'success')
  router.replace('/login')
}

const syncInterval = ref('')

// App-wide message defaults — the bottom layer of the style stack; delivery
// rules and albums override these per field.
const defaultUseEmbed = ref<'on' | 'off'>('on')
const defaultTitle = ref('')
const defaultBody = ref('')
const defaultColor = ref('')

async function loadSync() {
  try {
    const s = await getSyncSettings()
    syncInterval.value = s.sync_interval
    defaultUseEmbed.value = s.message_style?.use_embed === false ? 'off' : 'on'
    defaultTitle.value = s.message_style?.title ?? ''
    defaultBody.value = s.message_style?.body ?? ''
    defaultColor.value = s.message_style?.color ?? ''
  } catch {
    // Ignore — typically not authenticated yet.
  }
}

async function saveSync() {
  busy.value = true
  try {
    const s = await putSyncSettings(syncInterval.value)
    syncInterval.value = s.sync_interval
    pushToast('Sync interval updated', 'success')
  } catch (e) {
    pushToast((e as Error).message, 'error')
  } finally {
    busy.value = false
  }
}

async function runSyncNow() {
  busy.value = true
  try {
    await triggerSyncNow()
    pushToast('Sync queued — running in the background', 'info')
    startJobs()
  } catch (e) {
    pushToast((e as Error).message, 'error')
  } finally {
    busy.value = false
  }
}

async function saveMessageDefaults() {
  busy.value = true
  try {
    await putMessageDefaults({
      use_embed: defaultUseEmbed.value === 'on',
      title: defaultTitle.value,
      body: defaultBody.value,
      color: defaultColor.value,
    })
    pushToast('Message defaults updated', 'success')
  } catch (e) {
    pushToast((e as Error).message, 'error')
  } finally {
    busy.value = false
  }
}

// ---------------------------------------------------------------- alerts --

// Failure alerts: a stored channel, or DISCORD_ALERT_CHANNEL_ID when the
// stored one is empty. An older bot has no endpoint, and the card says so.
const alerts = ref<AlertSettings | null>(null)
const alertsState = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const alertsError = ref('')
const alertEnabled = ref(false)
const alertChannel = ref('')
const alertBusy = ref(false)

/** The stored channel only: when it came from env, the field stays empty so
 *  saving does not pin the env value into the database. */
function storedChannel(a: AlertSettings) {
  return a.source === 'settings' ? a.channel_id : ''
}

// ---------------------------------------------------------------- ratings --

const ratingState = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const ratingError = ref('')
/** One emoji per line or separated by spaces, as typed. */
const ratingEmojisText = ref('')
const savedRatingEmojis = ref<string[]>([])
const ratingBusy = ref(false)

function parseEmojis(text: string): string[] {
  return text.split(/[\s,]+/).map((e) => e.trim()).filter(Boolean)
}

async function loadRatings() {
  try {
    const o = await getOptions()
    savedRatingEmojis.value = o.rating_emojis ?? []
    ratingEmojisText.value = savedRatingEmojis.value.join(' ')
    ratingState.value = 'ready'
  } catch (e) {
    if (isUnsupported(e)) ratingState.value = 'unsupported'
    else {
      ratingError.value = errorMessage(e)
      ratingState.value = 'error'
    }
  }
}

const ratingDirty = computed(() => parseEmojis(ratingEmojisText.value).join(' ') !== savedRatingEmojis.value.join(' '))

async function saveRatings() {
  ratingBusy.value = true
  try {
    const o = await patchOptions({ rating_emojis: parseEmojis(ratingEmojisText.value) })
    setOptions(o)
    savedRatingEmojis.value = o.rating_emojis ?? []
    ratingEmojisText.value = savedRatingEmojis.value.join(' ')
    pushToast(savedRatingEmojis.value.length ? 'Only the listed reactions rate albums now' : 'Any reaction rates albums now', 'success')
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    ratingBusy.value = false
  }
}

async function loadAlerts() {
  try {
    const a = await getAlertSettings()
    alerts.value = a
    alertEnabled.value = a.enabled
    alertChannel.value = storedChannel(a)
    alertsState.value = 'ready'
  } catch (e) {
    if (isUnsupported(e)) alertsState.value = 'unsupported'
    else {
      alertsError.value = errorMessage(e)
      alertsState.value = 'error'
    }
  }
}

const alertChannelInvalid = computed(() => alertChannel.value.trim() !== '' && !isSnowflake(alertChannel.value.trim()))
const alertsDirty = computed(
  () =>
    alerts.value !== null &&
    (alertEnabled.value !== alerts.value.enabled || alertChannel.value.trim() !== storedChannel(alerts.value)),
)
/** Where alerts would go with the form as it stands. */
const alertTarget = computed(() => alertChannel.value.trim() || alerts.value?.env_channel_id || '')

async function saveAlerts() {
  if (alertChannelInvalid.value) return
  alertBusy.value = true
  try {
    const a = await putAlertSettings({ enabled: alertEnabled.value, channel_id: alertChannel.value })
    alerts.value = a
    alertEnabled.value = a.enabled
    alertChannel.value = storedChannel(a)
    pushToast(a.enabled ? 'Failure alerts are on' : 'Failure alerts are off', 'success')
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    alertBusy.value = false
  }
}

async function testAlert() {
  alertBusy.value = true
  try {
    const r = await sendTestAlert()
    pushToast(r.sent ? `Test alert posted to #${r.channel_id}` : 'The bot did not post the test alert', r.sent ? 'success' : 'error')
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    alertBusy.value = false
  }
}

// ------------------------------------------------------------ image text --

// The OCR reader is a separate service reporting over the ingest API, so all
// this card can do is show how far it has got and put pictures back in its
// queue. It reads in the background every few minutes; the card follows it.

/** How often the card reloads itself while the tab is visible. */
const IMAGE_TEXT_REFRESH_MS = 30_000
/** Seconds a picture takes on one core, low and high (see the bot README). */
const SECONDS_PER_PICTURE = [1.5, 3] as const

const imageText = ref<ImageTextStatus | null>(null)
const imageTextState = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const imageTextError = ref('')
const imageTextBusy = ref(false)
/** The outcome of the last action, shown under the buttons until the next one. */
const imageTextResult = ref('')
let imageTextSeq = 0
let imageTextLoadedAt = 0
let imageTextTimer: ReturnType<typeof setInterval> | null = null

async function loadImageText() {
  const mine = ++imageTextSeq
  try {
    const s = await getImageTextStatus()
    if (mine !== imageTextSeq) return
    imageText.value = s
    imageTextState.value = 'ready'
    imageTextLoadedAt = Date.now()
  } catch (e) {
    if (mine !== imageTextSeq) return
    if (isUnsupported(e)) imageTextState.value = 'unsupported'
    else if (!imageText.value) {
      // A failed background refresh keeps the last good numbers on screen.
      imageTextError.value = errorMessage(e)
      imageTextState.value = 'error'
    }
  }
}

const lastRun = computed(() => imageText.value?.last_run ?? null)
const retryable = computed(() => (imageText.value ? imageText.value.failed + imageText.value.given_up : 0))
/** Rows a full reset drops: everything recorded except corrections. */
const rereadable = computed(() => {
  const s = imageText.value
  return s ? Math.max(0, s.done - s.edited + s.failed + s.given_up) : 0
})
const readShare = computed(() => {
  const s = imageText.value
  return s && s.images > 0 ? Math.min(1, s.done / s.images) : 0
})

const imageTextBadge = computed(() => {
  const s = imageText.value
  if (!s) return null
  if (lastRun.value?.status === 'running') return { label: 'reading', tone: 'badgeAccent badgeDot' }
  if (s.images === 0) return { label: 'no pictures', tone: 'badgeMuted' }
  if (s.pending > 0) return { label: `${formatInt(s.pending)} waiting`, tone: 'badgeInfo' }
  return { label: 'all read', tone: 'badgeOk' }
})

const imageTextCounts = computed(() => {
  const s = imageText.value
  if (!s) return []
  return [
    { label: 'With text', value: s.with_text, hint: 'Read, and the reader found words in them', alert: false },
    { label: 'Failed', value: s.failed, hint: 'Will be tried again on a later pass', alert: s.failed > 0 },
    { label: 'Given up', value: s.given_up, hint: 'Failed three times; left alone until Retry failed', alert: s.given_up > 0 },
    { label: 'Corrected', value: s.edited, hint: 'Typed in by hand on the Images page; never read over', alert: false },
    { label: 'Waiting', value: s.pending, hint: 'Never read, or failed with attempts left', alert: false },
  ]
})

function runTone(status: string) {
  if (status === 'succeeded') return 'runOk'
  if (status === 'failed') return 'runFailed'
  return 'runRunning badgeDot'
}

/** "2–4 hours" for that many pictures, from the per-picture timing above. */
function readingTime(pictures: number): string {
  const [low, high] = SECONDS_PER_PICTURE.map((s) => s * pictures)
  if (high < 120) return 'a minute or two'
  if (high < 2 * 3600) return `${Math.max(1, Math.round(low / 60))}–${Math.round(high / 60)} minutes`
  return `${Math.max(1, Math.round(low / 3600))}–${Math.round(high / 3600)} hours`
}

async function resetText(scope: ImageTextResetScope) {
  if (scope === 'all') {
    const edited = imageText.value?.edited ?? 0
    const ok = await confirm({
      title: 'Read every picture again?',
      message:
        `The reader drops the text of ${plural(rereadable.value, 'picture')} and reads them again from scratch. ` +
        (edited ? `Text corrected by hand (${plural(edited, 'picture')}) is kept. ` : '') +
        'Until a picture has been read again, a search will not find it. ' +
        'Reading is slow — 1.5 to 3 seconds a picture on one core, hours for a large library — ' +
        `so this takes about ${readingTime(rereadable.value)} here.`,
      confirmLabel: 'Read everything again',
      danger: true,
    })
    if (!ok) return
  }
  imageTextBusy.value = true
  imageTextResult.value = ''
  try {
    const { reset } = await resetImageText(scope)
    imageTextResult.value =
      reset === 0
        ? 'Nothing to queue: no picture matched.'
        : `${plural(reset, 'picture')} queued to be read again. The reader picks them up on its next pass.`
    await loadImageText()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    imageTextBusy.value = false
  }
}

/** A hidden tab skips its refreshes, then catches up as soon as it is shown. */
function onImageTextVisibility() {
  if (!document.hidden && imageTextState.value === 'ready' && Date.now() - imageTextLoadedAt >= IMAGE_TEXT_REFRESH_MS) {
    void loadImageText()
  }
}

onMounted(() => {
  loadSync()
  loadIngestStatus()
  loadAlerts()
  loadRatings()
  void loadImageText()
  imageTextTimer = setInterval(() => {
    if (!document.hidden && imageTextState.value === 'ready') void loadImageText()
  }, IMAGE_TEXT_REFRESH_MS)
  document.addEventListener('visibilitychange', onImageTextVisibility)
})

onBeforeUnmount(() => {
  if (imageTextTimer !== null) clearInterval(imageTextTimer)
  document.removeEventListener('visibilitychange', onImageTextVisibility)
})
</script>

<template>
  <PageHeader title="Settings" description="How this console reaches the bot, and the bot-wide settings it can change." />

  <section class="panel settingsSection">
    <h2 class="panelTitle">Connection</h2>
    <p class="muted">
      API base is stored in this browser. The admin key is kept in <strong>session storage</strong> only (cleared when you close the tab).
    </p>

    <label class="settingsField">
      API base URL
      <input v-model="apiBase" type="url" autocomplete="url" />
    </label>
    <label class="settingsField">
      Active endpoint
      <input :value="normalizedBase" readonly class="inputReadonly" />
    </label>

    <div class="row">
      <button type="button" class="btnCompact" :disabled="busy" @click="checkHealth">Test health</button>
      <span class="healthPill" :class="`health-${health}`">{{ health }}</span>
      <button type="button" class="btnCompact" :disabled="busy || !adminKey" @click="testAdmin">Verify admin key</button>
    </div>
  </section>

  <section class="panel settingsSection">
    <h2 class="panelTitle">Sync</h2>
    <p class="muted">How often the bot reconciles the media source into the database, plus an on-demand run.</p>

    <label class="settingsField">
      Sync interval (Go duration or cron, e.g. 1h or 0 9 * * *)
      <input v-model="syncInterval" placeholder="e.g. 1h or 0 9 * * *" />
    </label>

    <div class="row">
      <button type="button" class="btnCompact btnPrimary" :disabled="busy || !syncInterval.trim()" @click="saveSync">Save interval</button>
      <button type="button" class="btnCompact" :disabled="busy" @click="runSyncNow">Sync now</button>
    </div>
  </section>

  <LibraryLayoutPanel />

  <AutoTagsPanel />

  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">Image text</h2>
      <span v-if="imageTextState === 'ready' && imageTextBadge" class="badge" :class="imageTextBadge.tone">{{ imageTextBadge.label }}</span>
      <p class="panelDesc">
        The <code>ocr</code> service reads the words in every picture, so the viewer can find a meme by what it says.
        It looks for unread pictures every 5 minutes; videos are not read. Corrections are made on the
        <RouterLink to="/images">Images</RouterLink> page.
      </p>
    </div>

    <StateBlock v-if="imageTextState === 'loading'" kind="loading" compact message="Loading the reader's progress…" />
    <StateBlock v-else-if="imageTextState === 'unsupported'" kind="unsupported" compact title="Needs a newer bot">
      This bot version does not read text in pictures (<code>/v1/admin/image-text/status</code>). Update the bot and
      start its <code>ocr</code> service to search pictures by their words.
    </StateBlock>
    <StateBlock
      v-else-if="imageTextState === 'error'"
      kind="error"
      compact
      title="Could not load the reader's progress"
      :message="imageTextError"
      @retry="loadImageText"
    />

    <div v-else-if="imageText" class="ocrCard">
      <div v-if="imageText.images > 0 && !lastRun" class="notice noticeWarn">
        <p>
          No reader has reported a run yet, so the <code>ocr</code> service may not be running. It is part of both
          compose files; <code>docker compose ps ocr</code> shows whether it is up.
        </p>
      </div>

      <div class="ocrProgress">
        <div class="ocrProgressHead">
          <span>
            <strong class="num">{{ formatInt(imageText.done) }}</strong> of
            <strong class="num">{{ formatInt(imageText.images) }}</strong> {{ imageText.images === 1 ? 'picture' : 'pictures' }} read
          </span>
          <span class="ocrPercent num">{{ imageText.images > 0 ? formatPercent(readShare) : '—' }}</span>
        </div>
        <div
          class="meterTrack ocrTrack"
          role="progressbar"
          aria-label="Pictures read"
          :aria-valuemin="0"
          :aria-valuemax="imageText.images"
          :aria-valuenow="imageText.done"
        >
          <span class="meterFill" :style="{ width: `${readShare * 100}%` }"></span>
        </div>
      </div>

      <dl class="ocrCounts">
        <div v-for="c in imageTextCounts" :key="c.label" class="ocrCount" :title="c.hint">
          <dt>{{ c.label }}</dt>
          <dd class="num" :class="{ textDanger: c.alert }">{{ formatInt(c.value) }}</dd>
        </div>
      </dl>

      <div class="ocrRun">
        <span class="ocrRunLabel">Last run</span>
        <template v-if="lastRun">
          <span class="eventBadge" :class="runTone(lastRun.status)">{{ lastRun.status }}</span>
          <span class="ocrRunSummary">{{ lastRun.summary || lastRun.task || 'No summary' }}</span>
          <RelTime :value="lastRun.finished_at ?? lastRun.started_at" class="ocrRunWhen" />
        </template>
        <span v-else class="ocrRunNone">none yet</span>
        <RouterLink class="panelLink ocrRunLink" :to="{ path: '/logs', query: { source: 'image_text' } }">Reader runs →</RouterLink>
        <p v-if="lastRun?.error" class="ocrRunError">{{ lastRun.error }}</p>
      </div>

      <div class="ocrFoot">
        <div class="row ocrActions">
          <button
            type="button"
            class="btnCompact"
            :disabled="imageTextBusy || retryable === 0"
            :title="retryable === 0 ? 'No picture has failed' : `Queue the ${plural(retryable, 'picture')} that failed, given up included`"
            @click="resetText('failed')"
          >
            Retry failed
          </button>
          <button
            type="button"
            class="btnCompact"
            :disabled="imageTextBusy || rereadable === 0"
            title="Drop the text of every picture not corrected by hand, and read it all again"
            @click="resetText('all')"
          >
            Read everything again
          </button>
        </div>
        <p class="ocrResult" role="status" aria-live="polite">{{ imageTextResult }}</p>
      </div>
    </div>
  </section>

  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">Failure alerts</h2>
      <span v-if="alertsState === 'ready' && alerts" class="badge" :class="alerts.enabled && alerts.source !== 'none' ? 'badgeOk' : 'badgeMuted'">
        {{ alerts.enabled ? (alerts.source === 'none' ? 'on, no channel' : 'on') : 'off' }}
      </span>
      <p class="panelDesc">
        Posts a short note to a Discord channel when a run fails — a sync, a scheduled send, or a client reporting to
        <code>/v1/runs</code> — and another when it recovers. At most one alert per task every 6 hours.
      </p>
    </div>

    <StateBlock v-if="alertsState === 'loading'" kind="loading" compact message="Loading alert settings…" />
    <StateBlock v-else-if="alertsState === 'unsupported'" kind="unsupported" compact title="Needs a newer bot">
      This bot version has no failure alerts (<code>/v1/admin/alert-settings</code>). Update the bot to turn them on here.
    </StateBlock>
    <StateBlock v-else-if="alertsState === 'error'" kind="error" compact title="Could not load alert settings" :message="alertsError" @retry="loadAlerts" />

    <form v-else class="alertsForm" @submit.prevent="saveAlerts">
      <ToggleSwitch v-model="alertEnabled" label="Post an alert when a run fails" :disabled="alertBusy" />

      <label class="settingsField">
        <span>Alert channel ID <span class="fieldOptional">(optional)</span></span>
        <input
          v-model="alertChannel"
          inputmode="numeric"
          autocomplete="off"
          :aria-invalid="alertChannelInvalid || undefined"
          :placeholder="alerts?.env_channel_id ? `Empty: ${alerts.env_channel_id} from DISCORD_ALERT_CHANNEL_ID` : 'Discord channel ID'"
        />
        <span v-if="alertChannelInvalid" class="fieldError">A channel ID is a number of 15 to 21 digits.</span>
        <span v-else-if="alertChannel.trim()" class="fieldHint">Alerts go to this channel.</span>
        <span v-else-if="alerts?.env_channel_id" class="fieldHint">
          Empty: alerts go to <span class="mono">{{ alerts.env_channel_id }}</span>, set by DISCORD_ALERT_CHANNEL_ID on the bot.
        </span>
        <span v-else class="fieldHint">No channel here and none in the bot's environment.</span>
      </label>

      <p v-if="alertEnabled && !alertTarget" class="notice noticeWarn">
        Alerts are on but have nowhere to go: enter a channel, or set DISCORD_ALERT_CHANNEL_ID on the bot.
      </p>

      <div class="row">
        <button type="submit" class="btnCompact btnPrimary" :disabled="alertBusy || !alertsDirty || alertChannelInvalid">Save alerts</button>
        <button
          type="button"
          class="btnCompact"
          :disabled="alertBusy || alertsDirty || !alerts?.channel_id"
          :title="alertsDirty ? 'Save first: the test uses the saved settings' : 'Post a test alert to the saved channel'"
          @click="testAlert"
        >
          Send test alert
        </button>
      </div>
    </form>
  </section>

  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">Ratings</h2>
      <p class="panelDesc">
        A reaction on the bot's post of an album raises that album's rating, which a rule weighted by rating draws on.
        List the reactions that count, or leave it empty for any reaction.
      </p>
    </div>

    <StateBlock v-if="ratingState === 'loading'" kind="loading" compact message="Loading rating settings…" />
    <StateBlock v-else-if="ratingState === 'unsupported'" kind="unsupported" compact title="Needs a newer bot">
      This bot version counts every reaction and has no <code>/v1/admin/options</code> to change that.
    </StateBlock>
    <StateBlock v-else-if="ratingState === 'error'" kind="error" compact title="Could not load rating settings" :message="ratingError" @retry="loadRatings" />

    <form v-else class="alertsForm" @submit.prevent="saveRatings">
      <label class="settingsField">
        <span>Reactions that count <span class="fieldOptional">(optional)</span></span>
        <input v-model="ratingEmojisText" autocomplete="off" placeholder="Empty: any reaction counts" />
        <span class="fieldHint">
          Separate them with spaces. A custom emoji goes in by its name, or as <span class="mono">name:id</span>.
        </span>
      </label>
      <div class="row">
        <button type="submit" class="btnCompact btnPrimary" :disabled="ratingBusy || !ratingDirty">Save ratings</button>
      </div>
    </form>
  </section>

  <section class="panel settingsSection">
    <h2 class="panelTitle">Logs</h2>
    <p class="muted">
      External clients report their runs to <code>POST {{ normalizedBase }}/v1/runs</code> and appear on the
      <RouterLink to="/logs">Logs</RouterLink> page beside the bot's own. Runs are kept for 30 days.
    </p>

    <p class="muted">
      Ingest key:
      <strong v-if="ingestConfigured === true">configured</strong>
      <strong v-else-if="ingestConfigured === false">not set — every request to /v1/runs is refused</strong>
      <strong v-else>unknown</strong>
    </p>

    <label class="settingsField">
      New ingest API key
      <input
        v-model="newIngestKey"
        type="password"
        autocomplete="new-password"
        placeholder="Leave empty to fall back to INGEST_API_KEY from the environment"
      />
      <span class="fieldHint">
        Write-only: the stored key is never sent back to this page, so replacing it is the only way to change it.
        This is a different credential from the admin key — a client that reports runs cannot touch anything else.
      </span>
    </label>

    <div class="row">
      <button type="button" class="btnCompact btnPrimary" :disabled="busy" @click="saveIngestKey">
        {{ newIngestKey.trim() ? 'Save ingest key' : 'Clear stored key' }}
      </button>
    </div>
  </section>

  <ApiKeysPanel />

  <AnnotationsPanel />

  <WebhooksPanel />

  <CustomCommandsPanel />

  <ViewerExtensionsPanel />

  <section class="panel settingsSection">
    <h2 class="panelTitle">Message defaults</h2>
    <p class="muted">
      The bottom layer of message presentation. Delivery rules override these per field,
      and an album's own config overrides both.
    </p>

    <label class="settingsField">
      Format
      <select v-model="defaultUseEmbed" class="selectCompact">
        <option value="on">Embed</option>
        <option value="off">Plain text</option>
      </select>
    </label>
    <label class="settingsField">
      Default title (optional)
      <input v-model="defaultTitle" placeholder="empty = album name" />
    </label>
    <label class="settingsField">
      Default body (optional)
      <input v-model="defaultBody" placeholder="empty = built-in caption" />
    </label>
    <label class="settingsField">
      Embed color (optional)
      <input v-model="defaultColor" placeholder="#5390ff — empty = per send mode" />
    </label>

    <PlaceholderHint />
    <div class="row">
      <button type="button" class="btnCompact btnPrimary" :disabled="busy" @click="saveMessageDefaults">Save message defaults</button>
    </div>
  </section>

  <section class="panel settingsSection">
    <h2 class="panelTitle">Session key</h2>
    <p v-if="adminKey" class="muted">A key is loaded for this session. Enter a new value below to replace it.</p>
    <p v-else class="muted">No key in session — sign in again from the login page.</p>

    <label class="settingsField">
      New admin API key (optional)
      <input v-model="newKey" type="password" autocomplete="new-password" placeholder="Leave empty to keep current" />
    </label>

    <div class="row">
      <button type="button" class="btnCompact" :disabled="busy || !newKey.trim()" @click="saveNewKey">Save new key</button>
      <button type="button" class="btnDanger btnCompact" :disabled="busy" @click="logout">Sign out</button>
    </div>
  </section>
</template>

<style scoped>
/* One field per row: a two-up grid put unrelated inputs side by side and made
   "Active endpoint" read as part of the field next to it. */
.settingsField {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  max-width: 34rem;
  margin-bottom: var(--sp-5);
}

.fieldHint {
  font-weight: 400;
  font-size: var(--fs-xs);
  color: var(--text-muted);
}

/* Each area is its own panel, so the boundaries are visible rather than implied
   by a heading. */
.settingsSection > .panelTitle {
  margin-bottom: var(--sp-2);
}

.alertsForm {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.alertsForm .settingsField {
  margin-bottom: 0;
}

/* ---- Image text ---- */

.ocrCard {
  display: flex;
  flex-direction: column;
  gap: var(--sp-6);
  max-width: var(--measure);
}

.ocrCard > .notice {
  margin-bottom: 0;
}

.ocrProgress {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
}

.ocrProgressHead {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--sp-3);
  font-size: var(--fs-md);
  color: var(--text-muted);
}

.ocrProgressHead strong {
  color: var(--text-strong);
  font-weight: 600;
}

.ocrPercent {
  font-size: var(--fs-sm);
}

/* Five small tiles: a figure each, labelled above it. */
.ocrCounts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(6.5rem, 1fr));
  gap: var(--sp-3);
  margin: 0;
}

.ocrCount {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  padding: var(--sp-3) var(--sp-4);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--surface-alt);
  cursor: help;
}

.ocrCount dt {
  font-size: var(--fs-xs);
  color: var(--text-muted);
}

.ocrCount dd {
  margin: 0;
  font-size: var(--fs-h3);
  font-weight: 600;
  color: var(--text-strong);
}

.ocrCount dd.textDanger {
  color: var(--danger-text);
}

.ocrRun {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--sp-2) var(--sp-3);
  font-size: var(--fs-md);
}

.ocrRunLabel {
  font-size: var(--fs-sm);
  font-weight: 600;
  color: var(--text-label);
}

.ocrRunSummary {
  min-width: 0;
  color: var(--text-strong);
  overflow-wrap: anywhere;
}

.ocrRunNone,
.ocrRunWhen {
  font-size: var(--fs-sm);
  color: var(--text-muted);
}

.ocrRunLink {
  margin-left: auto;
}

.ocrRunError {
  flex-basis: 100%;
  margin: 0;
  font-size: var(--fs-sm);
  color: var(--danger-text);
  overflow-wrap: anywhere;
}

.ocrActions {
  margin-bottom: 0;
}

.ocrResult {
  margin: var(--sp-3) 0 0;
  font-size: var(--fs-sm);
  color: var(--text-muted);
}

.ocrResult:empty {
  margin: 0;
}
</style>
