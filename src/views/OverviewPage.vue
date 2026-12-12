<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import ColumnChart, { type ChartSeries } from '../components/ColumnChart.vue'
import PageHeader from '../components/PageHeader.vue'
import RelTime from '../components/RelTime.vue'
import StateBlock from '../components/StateBlock.vue'
import { useAsyncTask } from '../composables/useAsyncTask'
import { useJobs } from '../composables/useJobs'
import { useToast } from '../composables/useToast'
import { errorMessage, getOverview, isUnsupported, triggerSyncNow } from '../services/adminApi'
import type { Overview, TodayItem } from '../types/admin'
import { eventStyle } from '../utils/events'
import { formatInt, formatPercent, plural } from '../utils/format'
import { formatAbsolute, formatWhen, localTimeZone } from '../utils/time'

/** How often the page reloads itself while the tab is visible. */
const REFRESH_MS = 60_000
/** How often the countdown to the next send re-renders. */
const TICK_MS = 5_000
/** Sends that already ran, and sends still to come, shown before a "show
 *  more": a rule firing every few minutes would otherwise bury the rest. */
const PAST_PREVIEW = 3
const UPCOMING_PREVIEW = 6

type Failure = Overview['failures'][number]

const { busy: syncing, runTask } = useAsyncTask()
const { pushToast } = useToast()
const { start: startJobs } = useJobs()

const tz = localTimeZone()
const data = ref<Overview | null>(null)
const status = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const error = ref('')
const refreshing = ref(false)
let seq = 0
let loadedAt = 0

async function load() {
  const mine = ++seq
  refreshing.value = true
  try {
    const out = await getOverview(tz)
    if (mine !== seq) return
    data.value = out
    status.value = 'ready'
    error.value = ''
    loadedAt = Date.now()
  } catch (e) {
    if (mine !== seq) return
    if (isUnsupported(e)) {
      status.value = 'unsupported'
    } else {
      error.value = errorMessage(e)
      // Keep showing the last good page; the banner says it is stale.
      if (!data.value) status.value = 'error'
    }
  } finally {
    if (mine === seq) refreshing.value = false
  }
}

async function syncNow() {
  await triggerSyncNow()
  pushToast('Sync queued — running in the background', 'info')
  startJobs()
}

// --------------------------------------------- refresh and the live clock --

const now = ref(Date.now())
let refreshTimer: ReturnType<typeof setInterval> | null = null
let tickTimer: ReturnType<typeof setInterval> | null = null

/** A hidden tab skips its refreshes, then catches up as soon as it is shown. */
function onVisibility() {
  if (!document.hidden && Date.now() - loadedAt >= REFRESH_MS) void load()
}

onMounted(() => {
  void load()
  refreshTimer = setInterval(() => {
    if (!document.hidden) void load()
  }, REFRESH_MS)
  tickTimer = setInterval(() => (now.value = Date.now()), TICK_MS)
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  if (refreshTimer !== null) clearInterval(refreshTimer)
  if (tickTimer !== null) clearInterval(tickTimer)
  document.removeEventListener('visibilitychange', onVisibility)
})

// ------------------------------------------------------------- timeline --

const today = computed(() => data.value?.today ?? [])
const past = computed(() => today.value.filter((i) => i.state !== 'upcoming'))
const upcoming = computed(() => today.value.filter((i) => i.state === 'upcoming'))
const nextItem = computed(() => upcoming.value[0] ?? null)
const nextAfterToday = computed(() => data.value?.next_after_today ?? null)

const showAllPast = ref(false)
const showAllUpcoming = ref(false)

// One hidden row is not worth a button: show it instead.
const shownPast = computed(() =>
  showAllPast.value || past.value.length <= PAST_PREVIEW + 1 ? past.value : past.value.slice(-PAST_PREVIEW),
)
const hiddenPast = computed(() => past.value.length - shownPast.value.length)
const shownUpcoming = computed(() =>
  showAllUpcoming.value || upcoming.value.length <= UPCOMING_PREVIEW + 1
    ? upcoming.value
    : upcoming.value.slice(0, UPCOMING_PREVIEW),
)
const hiddenUpcoming = computed(() => upcoming.value.length - shownUpcoming.value.length)

const todaySummary = computed(() => {
  const sent = past.value.filter((i) => i.state === 'done').length
  const failed = past.value.filter((i) => i.state === 'failed').length
  const toGo = upcoming.value.length + (data.value?.today_more ?? 0)
  const parts = [`${formatInt(sent)} sent`]
  if (failed) parts.push(`${formatInt(failed)} failed`)
  parts.push(`${formatInt(toGo)} to go`)
  return parts.join(' · ')
})

const likely = computed(() => data.value?.next_likely ?? [])

/** The send "likely next" describes: the first upcoming send of the rule it
 *  was drawn for, today or the first one after midnight. */
const likelyTarget = computed<TodayItem | null>(() => {
  const ruleId = likely.value[0]?.rule_id
  if (!ruleId) return null
  const inToday = upcoming.value.find((i) => i.trigger_type === 'scheduled' && i.rule_id === ruleId)
  if (inToday) return inToday
  const after = nextAfterToday.value
  return after && after.trigger_type === 'scheduled' && after.rule_id === ruleId ? after : null
})

const clockFmt = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
function clock(iso: string | number) {
  return clockFmt.format(new Date(iso))
}

/** "in 2 h 14 m", counted down on the page's own clock. */
function countdown(iso: string): string {
  const ms = new Date(iso).getTime() - now.value
  if (ms <= 0) return 'due now'
  if (ms < 60_000) return 'in under a minute'
  const minutes = Math.floor(ms / 60_000)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h ? `in ${h} h ${m} m` : `in ${m} m`
}

function ruleLabel(i: TodayItem) {
  if (i.rule_name) return i.rule_name
  return i.rule_id ? `Rule #${i.rule_id}` : 'Manual send'
}

/** A send that ran is named by the album it picked; everything else by its rule. */
function itemTitle(i: TodayItem) {
  return i.state !== 'upcoming' && i.trigger_type === 'scheduled' && i.album_name ? i.album_name : ruleLabel(i)
}

function runsLink(i: TodayItem) {
  return { path: '/logs', query: { status: 'failed', source: i.trigger_type === 'digest' ? 'digest' : 'scheduled_send' } }
}

function albumLink(name: string) {
  return { path: '/albums', query: { q: name } }
}

// ------------------------------------------------------ needs attention --

function failureLink(f: Failure) {
  return { path: '/logs', query: { status: 'failed', source: f.source } }
}

function firstLine(s: string) {
  return s.split('\n', 1)[0].trim()
}

// --------------------------------------------------------------- health --

const health = computed(() => data.value?.health ?? null)

const syncPill = computed(() => {
  const h = health.value
  if (!h?.last_sync_at) return { cls: 'health-unknown', label: 'No sync yet' }
  if (h.last_sync_status === 'failed') return { cls: 'health-fail', label: 'Sync failed' }
  return { cls: 'health-ok', label: 'Synced' }
})

const alertsPill = computed(() => {
  const h = health.value
  if (!h?.alerts_enabled) return { cls: 'health-unknown', label: 'Alerts off', title: 'Failure alerts are switched off.' }
  if (!h.alerts_channel_set) {
    return { cls: 'health-fail', label: 'Alerts: no channel', title: 'Alerts are on but have no channel to post to.' }
  }
  return { cls: 'health-ok', label: 'Alerts on', title: 'Failures are posted to the alert channel.' }
})

// ----------------------------------------------------------------- week --

const days = computed(() => data.value?.daily ?? [])

const weekSeries = computed<ChartSeries[]>(() => [
  { key: 'sends', label: 'Sends', cls: 'series-1', values: days.value.map((d) => d.scheduled_sends) },
  { key: 'failed', label: 'Failed runs', cls: 'series-critical', values: days.value.map((d) => d.failed_runs) },
])

const week = computed(() => ({
  sends: days.value.reduce((a, d) => a + d.scheduled_sends, 0),
  files: days.value.reduce((a, d) => a + d.new_files, 0),
  failed: days.value.reduce((a, d) => a + d.failed_runs, 0),
}))

const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
function formatDay(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return dayFormat.format(new Date(y, m - 1, d))
}
</script>

<template>
  <PageHeader title="Overview" class="ovHeader">
    <template v-if="health" #description>
      <span class="pills">
        <span class="healthPill" :class="health.database_status === 'ok' ? 'health-ok' : 'health-fail'">
          Database {{ health.database_status === 'ok' ? 'ok' : 'unreachable' }}
        </span>
        <span class="healthPill" :class="health.discord_connected ? 'health-ok' : 'health-fail'">
          Discord: {{ health.discord_connected ? health.discord_user || 'connected' : 'disconnected' }}
        </span>
        <span class="healthPill" :class="syncPill.cls" :title="`Sync interval: ${health.sync_interval || '—'}`">
          {{ syncPill.label }}<template v-if="health.last_sync_at">&nbsp;<RelTime :value="health.last_sync_at" /></template>
        </span>
        <RouterLink to="/settings" class="healthPill" :class="alertsPill.cls" :title="alertsPill.title">
          {{ alertsPill.label }}
        </RouterLink>
      </span>
    </template>
    <template #actions>
      <button type="button" class="btnCompact" :disabled="refreshing" @click="load">
        <span v-if="refreshing && data" class="btnSpinner" aria-hidden="true"></span>
        Refresh
      </button>
      <button type="button" class="btnCompact btnPrimary" :disabled="syncing" @click="runTask(syncNow)">Sync now</button>
    </template>
  </PageHeader>

  <section v-if="status === 'loading'" class="panel"><StateBlock kind="loading" message="Loading today…" /></section>
  <section v-else-if="status === 'unsupported'" class="panel">
    <StateBlock kind="unsupported" title="This bot has no overview yet">
      The Overview needs <code>GET /v1/admin/overview</code>, which this bot version does not have. Update the bot and
      reload; every other page keeps working.
    </StateBlock>
  </section>
  <section v-else-if="status === 'error'" class="panel">
    <StateBlock kind="error" title="Could not load the overview" :message="error" @retry="load" />
  </section>

  <template v-else-if="data">
    <p v-if="error" class="notice noticeWarn" role="status">Showing earlier data: {{ error }}</p>

    <div class="ovMain">
      <!-- Today: the hero -->
      <section class="panel" aria-labelledby="ovToday">
        <div class="panelHeader">
          <h2 id="ovToday" class="panelTitle">Today</h2>
          <span class="panelMeta num">{{ todaySummary }}</span>
        </div>

        <StateBlock v-if="!today.length && !nextAfterToday" kind="empty" compact title="Nothing posts on a schedule">
          No enabled rule sends albums or digests on a timer.
          <RouterLink to="/schedule/new">Create one</RouterLink> and its sends show up here.
        </StateBlock>

        <ol v-else class="timeline">
          <li v-if="hiddenPast > 0" class="tlRow tlMoreRow">
            <span class="tlTime"></span>
            <span class="tlRail" aria-hidden="true"></span>
            <div class="tlBody">
              <button type="button" class="btnGhost btnCompact" @click="showAllPast = true">
                Show {{ plural(hiddenPast, 'earlier send') }}
              </button>
            </div>
          </li>
          <li v-else-if="data.today_earlier > 0" class="tlRow tlMoreRow">
            <span class="tlTime"></span>
            <span class="tlRail" aria-hidden="true"></span>
            <div class="tlBody small muted">
              {{ plural(data.today_earlier, 'earlier send') }} today —
              <RouterLink to="/logs">see the Runs log</RouterLink>
            </div>
          </li>

          <li v-for="item in shownPast" :key="`run-${item.run_id}`" class="tlRow" :class="`tl-${item.state}`">
            <time class="tlTime" :datetime="item.at" :title="formatAbsolute(item.at)">{{ clock(item.at) }}</time>
            <span class="tlRail" aria-hidden="true">
              <span class="tlMark">
                <svg v-if="item.state === 'done'" viewBox="0 0 16 16"><path d="M4 8.4l2.6 2.6L12 5.6" /></svg>
                <svg v-else-if="item.state === 'failed'" viewBox="0 0 16 16"><path d="M8 4.2v4.6M8 11.6v.2" /></svg>
                <span v-else class="tlDot"></span>
              </span>
            </span>
            <div class="tlBody">
              <div class="tlTitle">
                <span class="tlName">{{ itemTitle(item) }}</span>
                <span v-if="item.trigger_type === 'digest'" class="badge badgeAccent">Digest</span>
                <span v-if="item.state === 'failed'" class="badge badgeDanger">Failed</span>
                <span v-else-if="item.state === 'running'" class="badge badgeAccent badgeDot">Sending</span>
              </div>
              <div class="tlMeta">
                <span v-if="itemTitle(item) !== ruleLabel(item)">{{ ruleLabel(item) }}</span>
                <span v-if="item.channel_id" class="mono" title="Channel id">#{{ item.channel_id }}</span>
              </div>
              <p v-if="item.state === 'failed'" class="tlFail">
                {{ item.summary || 'The send failed.' }}
                <RouterLink :to="runsLink(item)">Open in Runs →</RouterLink>
              </p>
            </div>
          </li>

          <li class="tlRow tlNowRow">
            <span class="tlTime">Now</span>
            <span class="tlRail" aria-hidden="true"><span class="tlNowDot"></span></span>
            <div class="tlBody"><span class="tlNowLine" aria-hidden="true"></span></div>
          </li>

          <li
            v-for="item in shownUpcoming"
            :key="`at-${item.rule_id}-${item.at}`"
            class="tlRow tl-upcoming"
            :class="{ tlNext: item === nextItem }"
          >
            <time class="tlTime" :datetime="item.at" :title="formatAbsolute(item.at)">{{ clock(item.at) }}</time>
            <span class="tlRail" aria-hidden="true">
              <span class="tlMark"><span v-if="item === nextItem" class="tlDot"></span></span>
            </span>
            <div class="tlBody">
              <div class="tlTitle">
                <span class="tlName">{{ ruleLabel(item) }}</span>
                <span v-if="item.trigger_type === 'digest'" class="badge badgeAccent">Digest</span>
              </div>
              <div class="tlMeta">
                <span v-if="item.channel_id" class="mono" title="Channel id">#{{ item.channel_id }}</span>
              </div>
              <p v-if="item === nextItem" class="tlCountdown" aria-live="off">{{ countdown(item.at) }}</p>
              <p v-if="item === likelyTarget && likely.length" class="tlLikely">
                Likely:
                <template v-for="(c, i) in likely" :key="c.album_id">
                  <span v-if="i" aria-hidden="true"> · </span>
                  <RouterLink :to="albumLink(c.album_name)">{{ c.album_name }}</RouterLink>
                  <span class="num">&nbsp;{{ formatPercent(c.probability) }}</span>
                </template>
              </p>
            </div>
          </li>

          <li v-if="hiddenUpcoming > 0" class="tlRow tlMoreRow">
            <span class="tlTime"></span>
            <span class="tlRail" aria-hidden="true"></span>
            <div class="tlBody">
              <button type="button" class="btnGhost btnCompact" @click="showAllUpcoming = true">
                Show {{ formatInt(hiddenUpcoming) }} more
              </button>
              <span v-if="data.today_more > 0" class="small muted">and {{ formatInt(data.today_more) }} after those</span>
            </div>
          </li>
          <li v-else-if="data.today_more > 0" class="tlRow tlMoreRow">
            <span class="tlTime"></span>
            <span class="tlRail" aria-hidden="true"></span>
            <div class="tlBody small muted">+{{ formatInt(data.today_more) }} more later today</div>
          </li>
        </ol>

        <div v-if="!upcoming.length && nextAfterToday" class="tlTomorrow">
          <p class="tlTomorrowHead">Nothing else is scheduled today.</p>
          <p class="tlTomorrowNext">
            Next: <strong>{{ ruleLabel(nextAfterToday) }}</strong>
            <span v-if="nextAfterToday.trigger_type === 'digest'" class="badge badgeAccent">Digest</span>
            {{ formatWhen(nextAfterToday.at) }} (<RelTime :value="nextAfterToday.at" />)
          </p>
          <p v-if="nextAfterToday === likelyTarget && likely.length" class="tlLikely">
            Likely:
            <template v-for="(c, i) in likely" :key="c.album_id">
              <span v-if="i" aria-hidden="true"> · </span>
              <RouterLink :to="albumLink(c.album_name)">{{ c.album_name }}</RouterLink>
              <span class="num">&nbsp;{{ formatPercent(c.probability) }}</span>
            </template>
          </p>
        </div>
      </section>

      <!-- Needs attention -->
      <section class="panel" aria-labelledby="ovAttention">
        <div class="panelHeader">
          <h2 id="ovAttention" class="panelTitle">Needs attention</h2>
          <span v-if="data.failed_7d" class="panelMeta num textDanger">
            {{ formatInt(data.failed_24h) }} in 24 h · {{ formatInt(data.failed_7d) }} in 7 days
          </span>
        </div>

        <div v-if="!data.failures.length" class="allClear" role="status">
          <svg class="allClearIcon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M8 12.4l2.8 2.8L16.2 9.8" />
          </svg>
          <div>
            <p class="allClearTitle">No failures in the last 7 days</p>
            <p class="allClearText">Sends, syncs and reported runs all finished cleanly.</p>
          </div>
        </div>

        <template v-else>
          <ul class="itemList">
            <li v-for="f in data.failures" :key="f.id">
              <div class="itemMain">
                <div class="failHead">
                  <span class="badge badgeDanger">{{ f.source }}</span>
                  <span v-if="f.task" class="failTask">{{ f.task }}</span>
                </div>
                <RouterLink class="failSummary" :to="failureLink(f)">{{ f.summary || 'Run failed' }}</RouterLink>
                <code v-if="f.error" class="failError" :title="f.error">{{ firstLine(f.error) }}</code>
              </div>
              <span class="itemAside"><RelTime :value="f.started_at" /></span>
            </li>
          </ul>
          <p class="attentionFoot">
            <RouterLink class="panelLink" to="/logs?status=failed">All failures in the Runs log →</RouterLink>
          </p>
        </template>
      </section>
    </div>

    <div class="ovBottom">
      <section class="panel" aria-labelledby="ovLibrary">
        <div class="panelHeader">
          <h2 id="ovLibrary" class="panelTitle">Library</h2>
          <RouterLink class="panelLink" to="/albums">Albums →</RouterLink>
        </div>
        <dl class="kpis">
          <div class="kpi">
            <dt>Albums</dt>
            <dd class="num">{{ formatInt(data.library.albums) }}</dd>
          </div>
          <div class="kpi">
            <dt>Images</dt>
            <dd class="num">{{ formatInt(data.library.images) }}</dd>
          </div>
          <div class="kpi">
            <dt>Videos</dt>
            <dd class="num">{{ formatInt(data.library.videos) }}</dd>
          </div>
          <div class="kpi">
            <dt>New today</dt>
            <dd class="num" :class="{ kpiGain: data.library.new_today > 0 }">+{{ formatInt(data.library.new_today) }}</dd>
          </div>
        </dl>
      </section>

      <section class="panel" aria-labelledby="ovWeek">
        <div class="panelHeader">
          <h2 id="ovWeek" class="panelTitle">Last 7 days</h2>
          <RouterLink class="panelLink" to="/stats">Full stats →</RouterLink>
        </div>
        <ColumnChart
          compact
          :labels="days.map((d) => d.date)"
          :series="weekSeries"
          :format="formatDay"
          :height="88"
          title="Scheduled sends and failed runs per day"
        />
        <p class="weekLine small muted">
          {{ plural(week.sends, 'send') }} · +{{ formatInt(week.files) }} {{ week.files === 1 ? 'file' : 'files' }} ·
          <span :class="{ textDanger: week.failed > 0 }">{{ plural(week.failed, 'failed run') }}</span>
        </p>
      </section>

      <section class="panel" aria-labelledby="ovActivity">
        <div class="panelHeader">
          <h2 id="ovActivity" class="panelTitle">Recent activity</h2>
          <RouterLink class="panelLink" to="/activity">View all →</RouterLink>
        </div>
        <ul v-if="data.recent_events.length" class="itemList">
          <li v-for="ev in data.recent_events" :key="ev.id">
            <span class="eventBadge" :class="eventStyle(ev.event_type).cls">{{ eventStyle(ev.event_type).label }}</span>
            <span class="itemMain evAlbum">{{ ev.album_name }}</span>
            <span class="itemAside"><RelTime :value="ev.created_at" /></span>
          </li>
        </ul>
        <StateBlock v-else kind="empty" compact message="No sync has changed the library yet." />
      </section>
    </div>

    <p class="small muted ovFoot">
      Updated <RelTime :value="data.generated_at" />. Today ends at midnight in {{ data.tz || tz }}; the page refreshes
      every minute while it is open.
    </p>
  </template>
</template>

<style scoped>
/* ------------------------------------------------------------- header -- */

/* The description's reading measure is for prose; four pills should stay on
   one row while the header has room for them. */
.ovHeader :deep(.pageDesc) {
  max-width: none;
}

.pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-2);
}

a.healthPill {
  text-decoration: none;
}

a.healthPill:hover {
  border-color: var(--accent-hover);
}

/* ------------------------------------------------------------- layout -- */

/* Today is the hero; what failed sits beside it, the rest underneath. On a
   narrow screen the source order is the reading order: Today, Needs
   attention, then the rest. */
.ovMain {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: 0 var(--sp-6);
  align-items: start;
}

.ovBottom {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 var(--sp-6);
  align-items: start;
}

@media (max-width: 980px) {
  .ovMain,
  .ovBottom {
    grid-template-columns: minmax(0, 1fr);
  }
}

.panelMeta {
  margin-left: auto;
  color: var(--text-strong);
  font-weight: 600;
  font-size: var(--fs-md);
}

.panelMeta.textDanger {
  color: var(--danger-text);
}

.ovFoot {
  margin: 0;
}

/* ----------------------------------------------------------- timeline -- */

/* One grid for the whole list, shared by every row through subgrid, so the
   hanging times and the rail line up whatever each row holds. */
.timeline {
  display: grid;
  grid-template-columns: max-content max-content minmax(0, 1fr);
  column-gap: var(--sp-4);
  margin: 0;
  padding: 0;
  list-style: none;
}

.tlRow {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
}

.tlTime {
  padding-top: var(--sp-2);
  color: var(--text-strong);
  font-size: var(--fs-h3);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.3;
  text-align: right;
  white-space: nowrap;
}

.tl-done .tlTime,
.tl-running .tlTime {
  color: var(--text-muted);
}

.tl-failed .tlTime {
  color: var(--danger-text);
}

/* The rail: a hairline through every row, a mark on the ones that are sends.
   Its font size is the time's, so the mark (1.05em) matches the digits. */
.tlRail {
  position: relative;
  display: flex;
  justify-content: center;
  font-size: var(--fs-h3);
}

.tlRail::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 50%;
  border-left: var(--sp-px) solid var(--border-subtle);
}

.tlRow:first-child .tlRail::before {
  top: var(--sp-5);
}

.tlRow:last-child .tlRail::before {
  bottom: auto;
  height: var(--sp-5);
}

.tlMark {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--size-icon);
  height: var(--size-icon);
  margin-top: calc(var(--sp-2) + var(--sp-0));
  border: var(--sp-px) solid var(--border-strong);
  border-radius: 50%;
  background: var(--surface-solid);
  color: var(--text-faint);
}

.tlMark svg {
  width: 72%;
  height: 72%;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.tlDot {
  width: 42%;
  height: 42%;
  border-radius: 50%;
  background: currentColor;
}

.tl-done .tlMark {
  border-color: var(--success-border);
  background: linear-gradient(var(--ok-bg), var(--ok-bg)), var(--surface-solid);
  color: var(--created-text);
}

.tl-failed .tlMark {
  border-color: var(--danger-border);
  background: linear-gradient(var(--danger-soft), var(--danger-soft)), var(--surface-solid);
  color: var(--danger-text);
}

.tl-running .tlMark,
.tlNext .tlMark {
  border-color: var(--accent-border);
  background: linear-gradient(var(--accent-soft), var(--accent-soft)), var(--surface-solid);
  color: var(--dot-running);
}

.tlBody {
  min-width: 0;
  padding: var(--sp-2) 0 var(--sp-5);
}

.tlTitle {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-1) var(--sp-3);
  min-height: calc(var(--fs-h3) * 1.3);
  color: var(--text-strong);
  font-size: var(--fs-base);
  font-weight: 600;
}

.tlName {
  overflow-wrap: anywhere;
}

.tl-done .tlTitle {
  color: var(--text-soft);
}

.tlMeta {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-4);
  color: var(--text-muted);
  font-size: var(--fs-sm);
}

.tlMeta:empty {
  display: none;
}

.tlFail {
  margin: var(--sp-1) 0 0;
  color: var(--danger-text);
  font-size: var(--fs-sm);
}

/* The next send: tinted, with its countdown and likely albums. */
.tlNext .tlBody {
  margin-bottom: var(--sp-4);
  padding: var(--sp-3) var(--sp-4);
  border: var(--sp-px) solid var(--border-accent);
  border-radius: var(--radius-md);
  background: var(--accent-soft);
}

.tlCountdown {
  margin: var(--sp-1) 0 0;
  color: var(--accent-text);
  font-size: var(--fs-lg);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.tlLikely {
  margin: var(--sp-1) 0 0;
  color: var(--text-muted);
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}

/* "Now": a small accent marker between what ran and what is to come. */
.tlNowRow .tlTime {
  align-self: center;
  padding: 0;
  color: var(--accent-text);
  font-size: var(--fs-xs);
  font-weight: 700;
  text-transform: uppercase;
}

.tlNowRow .tlRail {
  align-items: center;
}

.tlNowDot {
  position: relative;
  width: var(--size-dot);
  height: var(--size-dot);
  border-radius: 50%;
  background: var(--dot-running);
}

.tlNowRow .tlBody {
  display: flex;
  align-items: center;
  padding: var(--sp-2) 0;
}

.tlNowLine {
  flex: 1;
  border-top: var(--sp-px) dashed var(--accent-border);
}

.tlMoreRow .tlBody {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-1) 0 var(--sp-4);
}

.tlTomorrow {
  margin-top: var(--sp-3);
  padding: var(--sp-4) var(--sp-5);
  border: var(--sp-px) dashed var(--border-strong);
  border-radius: var(--radius-md);
}

.tlTomorrowHead {
  margin: 0;
  color: var(--text-strong);
  font-weight: 600;
}

.tlTomorrowNext {
  margin: var(--sp-1) 0 0;
  color: var(--text-muted);
  font-size: var(--fs-md);
}

/* ---------------------------------------------------- needs attention -- */

.allClear {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-4);
  padding: var(--sp-5);
  border: var(--sp-px) solid var(--created-border);
  border-radius: var(--radius-md);
  color: var(--created-text);
}

.allClearIcon {
  flex: none;
  width: var(--size-icon);
  height: var(--size-icon);
  font-size: var(--fs-2xl);
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.allClearTitle {
  margin: 0;
  font-weight: 600;
}

.allClearText {
  margin: var(--sp-1) 0 0;
  color: var(--text-muted);
  font-size: var(--fs-sm);
}

.failHead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
}

.failTask {
  color: var(--text-muted);
  font-size: var(--fs-sm);
  overflow-wrap: anywhere;
}

.failSummary {
  display: block;
  margin-top: var(--sp-1);
  color: var(--text-strong);
  font-weight: 600;
  text-decoration: none;
}

.failSummary:hover {
  text-decoration: underline;
}

.failError {
  display: block;
  margin-top: var(--sp-1);
  overflow: hidden;
  color: var(--danger-text);
  font-size: var(--fs-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attentionFoot {
  margin: var(--sp-5) 0 0;
}

/* --------------------------------------------------------- bottom row -- */

.kpis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--sp-5) var(--sp-6);
  margin: 0;
}

.kpi dt {
  color: var(--text-muted);
  font-size: var(--fs-sm);
}

.kpi dd {
  margin: var(--sp-0) 0 0;
  color: var(--text-strong);
  font-size: var(--fs-h2);
  font-weight: 600;
  line-height: 1.2;
}

.kpi dd.kpiGain {
  color: var(--created-text);
}

.weekLine {
  margin: var(--sp-3) 0 0;
}

.evAlbum {
  color: var(--text-strong);
  font-weight: 600;
}
</style>
