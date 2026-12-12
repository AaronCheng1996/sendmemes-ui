<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import ColumnChart, { type ChartSeries } from '../components/ColumnChart.vue'
import PageHeader from '../components/PageHeader.vue'
import RelTime from '../components/RelTime.vue'
import SegmentedControl from '../components/SegmentedControl.vue'
import StateBlock from '../components/StateBlock.vue'
import { errorMessage, getStats, isUnsupported } from '../services/adminApi'
import type { Stats, StatsAlbumRow } from '../types/admin'
import { formatBytes, formatInt, plural } from '../utils/format'
import { localTimeZone } from '../utils/time'

/** task_runs keeps this many days; older days of the run series read 0. */
const RUN_RETENTION_DAYS = 30

const RANGES = [
  { value: 7, label: '7 days' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: '1 year' },
]

const SEND_MODE_HELP: Record<string, string> = {
  Random: 'A random handful of the album per send',
  Single: 'One file per send',
  Order: 'The album in order, a batch per send',
  Video: 'Only the album’s videos',
  Custom: 'The album’s own send settings',
}

const route = useRoute()
const router = useRouter()

function rangeFromQuery(): number {
  const n = Number(route.query.days)
  return RANGES.some((r) => r.value === n) ? n : 30
}

const days = ref(rangeFromQuery())
const tz = localTimeZone()
const stats = ref<Stats | null>(null)
const status = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const error = ref('')
const refreshing = ref(false)
let seq = 0

async function load() {
  const mine = ++seq
  refreshing.value = true
  if (!stats.value) status.value = 'loading'
  try {
    const out = await getStats(days.value, tz)
    if (mine !== seq) return
    stats.value = out
    status.value = 'ready'
  } catch (e) {
    if (mine !== seq) return
    if (isUnsupported(e)) {
      status.value = 'unsupported'
    } else {
      error.value = errorMessage(e)
      // Keep showing the last good numbers; the banner says they are stale.
      if (!stats.value) status.value = 'error'
    }
  } finally {
    if (mine === seq) refreshing.value = false
  }
}

watch(days, (d) => {
  error.value = ''
  void router.replace({ query: { ...route.query, days: d === 30 ? undefined : String(d) } })
  void load()
})

onMounted(load)

// ------------------------------------------------------------- derived --

const daily = computed(() => stats.value?.daily ?? [])
const labels = computed(() => daily.value.map((d) => d.date))

/** Run counts only exist for the retained window; the charts show just that. */
const runWindow = computed(() => Math.min(days.value, RUN_RETENTION_DAYS))
const runDays = computed(() => daily.value.slice(-runWindow.value))
const runLabels = computed(() => runDays.value.map((d) => d.date))

function sum(list: number[]) {
  return list.reduce((a, b) => a + b, 0)
}

const totals = computed(() => ({
  newImages: sum(daily.value.map((d) => d.new_images)),
  newVideos: sum(daily.value.map((d) => d.new_videos)),
  sends: sum(runDays.value.map((d) => d.scheduled_sends)),
  syncs: sum(runDays.value.map((d) => d.sync_runs)),
  failed: sum(runDays.value.map((d) => d.failed_runs)),
}))

const mediaSeries = computed<ChartSeries[]>(() => [
  { key: 'images', label: 'Images', cls: 'series-1', values: daily.value.map((d) => d.new_images) },
  { key: 'videos', label: 'Videos', cls: 'series-2', values: daily.value.map((d) => d.new_videos) },
])

const runCharts = computed(() => [
  {
    key: 'sends',
    title: 'Scheduled sends',
    desc: 'Scheduled posts that went out.',
    total: totals.value.sends,
    series: [{ key: 'sends', label: 'Sends', cls: 'series-1', values: runDays.value.map((d) => d.scheduled_sends) }],
  },
  {
    key: 'syncs',
    title: 'Sync runs',
    desc: 'Library syncs, whatever their outcome.',
    total: totals.value.syncs,
    series: [{ key: 'syncs', label: 'Syncs', cls: 'series-1', values: runDays.value.map((d) => d.sync_runs) }],
  },
  {
    key: 'failed',
    title: 'Failed runs',
    desc: 'Runs from any source that ended in an error.',
    total: totals.value.failed,
    series: [{ key: 'failed', label: 'Failed', cls: 'series-critical', values: runDays.value.map((d) => d.failed_runs) }],
  },
])

const dayFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
function formatDay(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return dayFormat.format(new Date(y, m - 1, d))
}

// The API groups folders at the first depth that splits the library, so with a
// single root every path starts with that root's name. Showing it on every row
// says nothing; the full path stays in the row's tooltip.
function sharedFolderPrefix(paths: string[]): string {
  const split = paths.filter((p) => p !== '(none)').map((p) => p.split('/'))
  if (split.length < 2) return ''
  const shared: string[] = []
  for (let i = 0; split.every((s) => i < s.length - 1 && s[i] === split[0][i]); i++) shared.push(split[0][i])
  return shared.length ? shared.join('/') + '/' : ''
}

const folders = computed(() => {
  const list = (stats.value?.folders ?? []).map((f) => ({ ...f, files: f.images + f.videos }))
  const max = Math.max(1, ...list.map((f) => f.files))
  const prefix = sharedFolderPrefix(list.map((f) => f.path))
  return list.map((f) => ({
    ...f,
    share: f.files / max,
    label: f.path === '(none)' ? 'No folder' : f.path.slice(prefix.length),
  }))
})

const folderRoot = computed(() => sharedFolderPrefix(folders.value.map((f) => f.path)).replace(/\/$/, ''))

const sendModes = computed(() => {
  const entries = Object.entries(stats.value?.send_modes ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const max = Math.max(1, ...entries.map(([, n]) => n))
  return entries.map(([mode, n]) => ({ mode, n, share: n / max }))
})

function albumLink(row: StatsAlbumRow) {
  return { path: '/albums', query: { q: row.album_name } }
}
</script>

<template>
  <PageHeader title="Stats" description="What the library holds and what the bot has been doing with it.">
    <template #actions>
      <SegmentedControl v-model="days" :options="RANGES" label="Time range" />
      <button type="button" :disabled="refreshing" @click="load">
        <span v-if="refreshing && stats" class="btnSpinner" aria-hidden="true"></span>
        Refresh
      </button>
    </template>
  </PageHeader>

  <StateBlock v-if="status === 'loading'" kind="loading" message="Counting the library…" />
  <section v-else-if="status === 'unsupported'" class="panel">
    <StateBlock kind="unsupported" title="This bot has no stats yet">
      The Stats page needs <code>GET /v1/admin/stats</code>, which this bot version does not have. Update the bot and
      reload; everything else in the console keeps working.
    </StateBlock>
  </section>
  <section v-else-if="status === 'error'" class="panel">
    <StateBlock kind="error" title="Could not load stats" :message="error" @retry="load" />
  </section>

  <template v-else-if="stats">
    <p v-if="error" class="notice noticeWarn" role="status">Showing earlier numbers: {{ error }}</p>

    <div class="statGrid" :aria-busy="refreshing || undefined">
      <div class="statCard">
        <span class="statLabel">Albums</span>
        <span class="statValue num">{{ formatInt(stats.library.albums) }}</span>
        <span class="statNote">
          <template v-if="stats.library.missing_albums">
            <RouterLink to="/albums?missing=1">{{ formatInt(stats.library.missing_albums) }} missing</RouterLink> from the source
          </template>
          <template v-else>Every folder present</template>
        </span>
      </div>
      <div class="statCard">
        <span class="statLabel">Files</span>
        <span class="statValue num">{{ formatInt(stats.library.images + stats.library.videos) }}</span>
        <span class="statNote">{{ formatInt(stats.library.images) }} images · {{ formatInt(stats.library.videos) }} videos</span>
      </div>
      <div class="statCard">
        <span class="statLabel">Library size</span>
        <span class="statValue num">{{ formatBytes(stats.library.bytes) }}</span>
        <span class="statNote" title="Files a sync marked deleted. They come back if the folder does.">
          {{ formatInt(stats.library.deleted_files) }} removed {{ stats.library.deleted_files === 1 ? 'file' : 'files' }} kept
        </span>
      </div>
      <div class="statCard">
        <span class="statLabel">New files</span>
        <span class="statValue num">{{ formatInt(totals.newImages + totals.newVideos) }}</span>
        <span class="statNote">in the last {{ plural(days, 'day') }}</span>
      </div>
      <div class="statCard">
        <span class="statLabel">Scheduled sends</span>
        <span class="statValue num">{{ formatInt(totals.sends) }}</span>
        <span class="statNote">in the last {{ plural(runWindow, 'day') }}</span>
      </div>
      <div class="statCard">
        <span class="statLabel">Failed runs</span>
        <span class="statValue num" :class="{ textDanger: totals.failed > 0 }">{{ formatInt(totals.failed) }}</span>
        <span class="statNote">
          <RouterLink v-if="totals.failed > 0" to="/logs?status=failed">See the failures</RouterLink>
          <template v-else>in the last {{ plural(runWindow, 'day') }}</template>
        </span>
      </div>
    </div>

    <section class="panel">
      <div class="panelHeader">
        <h2 class="panelTitle">New media</h2>
        <span class="panelMeta num">
          {{ formatInt(totals.newImages) }} images · {{ formatInt(totals.newVideos) }} videos
        </span>
        <p class="panelDesc">Files that arrived each day and are still in the library.</p>
      </div>
      <ColumnChart :labels="labels" :series="mediaSeries" :format="formatDay" :height="180" title="New media per day" />
    </section>

    <p v-if="days > RUN_RETENTION_DAYS" class="small muted runNote">
      Run history is kept for {{ RUN_RETENTION_DAYS }} days, so the charts below cover the last {{ RUN_RETENTION_DAYS }} days
      of this range.
    </p>
    <div class="split3">
      <section v-for="c in runCharts" :key="c.key" class="panel">
        <div class="panelHeader">
          <h2 class="panelTitle">{{ c.title }}</h2>
          <span class="panelMeta num" :class="{ textDanger: c.key === 'failed' && c.total > 0 }">{{ formatInt(c.total) }}</span>
          <p class="panelDesc">{{ c.desc }}</p>
        </div>
        <ColumnChart :labels="runLabels" :series="c.series" :format="formatDay" :height="110" :title="`${c.title} per day`" />
      </section>
    </div>

    <div class="split">
      <section class="panel">
        <div class="panelHeader">
          <h2 class="panelTitle">Folders</h2>
          <p class="panelDesc">
            Files per folder<template v-if="folderRoot"> in {{ folderRoot }}</template>, largest first.
          </p>
        </div>
        <StateBlock v-if="!folders.length" kind="empty" compact message="No albums yet." />
        <ul v-else class="meterList">
          <li v-for="f in folders" :key="f.path" class="meterRow" :title="`${f.path}: ${plural(f.albums, 'album')}`">
            <span class="meterName">{{ f.label }}</span>
            <span class="meterTrack" aria-hidden="true"><span class="meterFill" :style="{ width: `${f.share * 100}%` }"></span></span>
            <span class="meterValue">
              <strong>{{ formatInt(f.files) }}</strong> files · {{ formatBytes(f.bytes) }}
            </span>
          </li>
        </ul>
      </section>

      <section class="panel">
        <div class="panelHeader">
          <h2 class="panelTitle">Send modes</h2>
          <p class="panelDesc">How albums are set to post when a scheduled rule picks them.</p>
        </div>
        <StateBlock v-if="!sendModes.length" kind="empty" compact message="No albums yet." />
        <ul v-else class="meterList">
          <li v-for="m in sendModes" :key="m.mode" class="meterRow" :title="SEND_MODE_HELP[m.mode]">
            <span class="meterName">{{ m.mode }}</span>
            <span class="meterTrack" aria-hidden="true"><span class="meterFill" :style="{ width: `${m.share * 100}%` }"></span></span>
            <span class="meterValue"><strong>{{ formatInt(m.n) }}</strong> {{ m.n === 1 ? 'album' : 'albums' }}</span>
          </li>
        </ul>
      </section>
    </div>

    <div class="split">
      <section class="panel">
        <div class="panelHeader">
          <h2 class="panelTitle">Top rated</h2>
          <RouterLink class="panelLink" to="/albums?sort=rating">All albums by rating →</RouterLink>
          <p class="panelDesc">A weighted draw picks these most often.</p>
        </div>
        <StateBlock v-if="!stats.top_rated.length" kind="empty" compact message="No album has a rating yet." />
        <div v-else class="tableWrap">
          <table class="tableCompact">
            <thead>
              <tr>
                <th scope="col">Album</th>
                <th scope="col" class="num">Rating</th>
                <th scope="col" class="num hideNarrow">Files</th>
                <th scope="col">Last sent</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in stats.top_rated" :key="a.album_id">
                <td><RouterLink :to="albumLink(a)">{{ a.album_name }}</RouterLink></td>
                <td class="num">{{ a.positive_rating }}</td>
                <td class="num hideNarrow">{{ formatInt(a.media_count) }}</td>
                <td class="nowrap"><RelTime :value="a.last_sent_at" empty="never" /></td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section class="panel">
        <div class="panelHeader">
          <h2 class="panelTitle">Waiting longest</h2>
          <p class="panelDesc">Albums never sent first, then the ones sent longest ago.</p>
        </div>
        <StateBlock v-if="!stats.least_recently_sent.length" kind="empty" compact message="No albums yet." />
        <div v-else class="tableWrap">
          <table class="tableCompact">
            <thead>
              <tr>
                <th scope="col">Album</th>
                <th scope="col">Last sent</th>
                <th scope="col" class="num">Rating</th>
                <th scope="col" class="num hideNarrow">Files</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in stats.least_recently_sent" :key="a.album_id">
                <td><RouterLink :to="albumLink(a)">{{ a.album_name }}</RouterLink></td>
                <td class="nowrap"><RelTime :value="a.last_sent_at" empty="never" /></td>
                <td class="num">{{ a.positive_rating }}</td>
                <td class="num hideNarrow">{{ formatInt(a.media_count) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <p class="small muted footNote">
      Counted <RelTime :value="stats.generated_at" />; days are calendar days in {{ stats.tz || tz }}.
    </p>
  </template>
</template>

<style scoped>
.panelMeta {
  margin-left: auto;
  color: var(--text-strong);
  font-weight: 600;
  font-size: var(--fs-md);
}

.runNote {
  margin: 0 0 var(--sp-4);
}

.footNote {
  margin: var(--sp-2) 0 0;
}
</style>
