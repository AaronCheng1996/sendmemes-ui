<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter, type RouteLocationRaw } from 'vue-router'

import PageHeader from '../components/PageHeader.vue'
import Pagination from '../components/Pagination.vue'
import RelTime from '../components/RelTime.vue'
import StateBlock from '../components/StateBlock.vue'
import { usePageSize } from '../composables/usePageSize'
import { errorMessage, isUnsupported, listAuditActions, listAuditLogs } from '../services/adminApi'
import type { AuditLog } from '../types/admin'

/** What each action the bot records means, in words. Unknown actions (a newer
 *  bot) still show, as their raw code. */
const ACTION_LABELS: Record<string, string> = {
  'album.create': 'Created an album',
  'album.update': 'Edited an album',
  'album.batch_update': 'Edited several albums at once',
  'album.delete': 'Deleted an album',
  'album.send_test': 'Test-sent an album',
  'image.create': 'Added an image',
  'image.update': 'Edited an image',
  'image.delete': 'Deleted an image',
  'rule.create': 'Created a rule',
  'rule.update': 'Edited a rule',
  'rule.delete': 'Deleted a rule',
  'rule.test': 'Test-sent a rule',
  'schedule.trigger_now': 'Sent a scheduled post now',
  'sync.trigger_now': 'Ran a sync',
  'sync.settings_update': 'Changed the sync interval',
  'settings.message_defaults': 'Changed message defaults',
  'settings.ingest_key': 'Changed the run ingest key',
  'settings.alerts': 'Changed failure alerts',
  'image_text.reset': 'Queued pictures to read again',
  'image_text.edit': "Corrected a picture's text",
}

const TARGET_LABELS: Record<string, string> = {
  album: 'Albums',
  image: 'Images',
  delivery_rule: 'Rules',
  schedule: 'Scheduled sends',
  sync: 'Syncs',
  app_settings: 'Settings',
  settings: 'Keys and alerts',
  image_text: 'Picture text',
}

const route = useRoute()
const router = useRouter()

const items = ref<AuditLog[]>([])
const total = ref(0)
const offset = ref(0)
const limit = usePageSize('sendmemes_ui_audit_page_size', 50)
const actions = ref<string[]>([])

const action = ref(typeof route.query.action === 'string' ? route.query.action : '')
const target = ref(typeof route.query.target === 'string' ? route.query.target : '')

const status = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const error = ref('')
const busy = ref(false)
let seq = 0

const expanded = ref<Set<number>>(new Set())
function toggle(id: number) {
  const next = new Set(expanded.value)
  if (!next.delete(id)) next.add(id)
  expanded.value = next
}

async function load() {
  const mine = ++seq
  busy.value = true
  try {
    const page = await listAuditLogs({ offset: offset.value, limit: limit.value, action: action.value, targetType: target.value })
    if (mine !== seq) return
    items.value = page.items ?? []
    total.value = page.total
    status.value = 'ready'
    error.value = ''
  } catch (e) {
    if (mine !== seq) return
    if (isUnsupported(e)) status.value = 'unsupported'
    else {
      error.value = errorMessage(e)
      status.value = 'error'
    }
  } finally {
    if (mine === seq) busy.value = false
  }
}

async function loadActions() {
  try {
    actions.value = await listAuditActions()
  } catch {
    // The filter falls back to the actions this console knows about.
    actions.value = Object.keys(ACTION_LABELS)
  }
}

onMounted(() => {
  void load()
  void loadActions()
})

watch([action, target], () => {
  void router.replace({ query: { ...route.query, action: action.value || undefined, target: target.value || undefined } })
  if (offset.value !== 0) offset.value = 0
  else void load()
})
watch([offset, limit], load)

const actionOptions = computed(() => {
  const set = new Set(actions.value)
  if (action.value) set.add(action.value)
  return [...set].sort().map((a) => ({ value: a, label: ACTION_LABELS[a] ?? a }))
})

const targetOptions = computed(() => {
  const set = new Set(Object.keys(TARGET_LABELS))
  for (const a of items.value) if (a.target_type) set.add(a.target_type)
  if (target.value) set.add(target.value)
  return [...set].sort().map((t) => ({ value: t, label: TARGET_LABELS[t] ?? t }))
})

const filtered = computed(() => Boolean(action.value || target.value))

function clearFilters() {
  action.value = ''
  target.value = ''
}

// ----------------------------------------------------------- presenting --

function actionLabel(a: string) {
  return ACTION_LABELS[a] ?? a
}

function actionTone(a: string) {
  const verb = a.split('.').pop() ?? ''
  if (verb === 'create') return 'badgeOk'
  if (verb === 'delete') return 'badgeDanger'
  if (verb.includes('test') || verb.includes('trigger') || verb === 'reset') return 'badgeAccent'
  if (a.startsWith('settings.') || verb.includes('settings') || verb.includes('key')) return 'badgeWarn'
  return 'badgeInfo'
}

function actorLabel(actor: string) {
  return !actor || actor === 'api_key' ? 'Admin key' : actor
}

function metaString(row: AuditLog, key: string): string {
  const v = row.metadata?.[key]
  return typeof v === 'string' || typeof v === 'number' ? String(v) : ''
}

type Target = { label: string; detail: string; to?: RouteLocationRaw }

function targetOf(row: AuditLog): Target {
  const id = row.target_id
  switch (row.target_type) {
    case 'delivery_rule':
      return {
        label: `Rule #${id}`,
        detail: metaString(row, 'name'),
        to: row.action === 'rule.delete' ? undefined : `/schedule/${id}`,
      }
    case 'album':
      if (row.action === 'album.batch_update') {
        // One entry for the whole batch: its target id lists every album.
        const n = Number(metaString(row, 'count')) || id.split(',').filter(Boolean).length
        return { label: `${n} album${n === 1 ? '' : 's'}`, detail: '', to: '/albums' }
      }
      return {
        label: `Album #${id}`,
        detail: metaString(row, 'name') || metaString(row, 'album_name'),
        to: row.action === 'album.delete' ? undefined : { path: '/albums', query: { q: metaString(row, 'name') || metaString(row, 'album_name') || undefined } },
      }
    case 'image':
      return { label: `Image #${id}`, detail: '', to: row.action === 'image.delete' ? undefined : '/images' }
    case 'schedule':
      return { label: 'Scheduled send', detail: id ? `#${id}` : '', to: '/schedule' }
    case 'sync':
      return { label: 'Library sync', detail: '', to: '/activity' }
    case 'app_settings':
    case 'settings':
      return { label: 'Settings', detail: id.replace(/_/g, ' '), to: '/settings' }
    case 'image_text':
      // An edit names its picture; a reset covers the library (its scope is in
      // the details), and the reader's progress is on the Settings page.
      return id
        ? { label: `Image #${id}`, detail: 'text', to: '/images' }
        : { label: 'Picture text', detail: '', to: '/settings' }
    default:
      return { label: row.target_type || '—', detail: id }
  }
}

function formatValue(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  if (typeof v === 'object') return JSON.stringify(v)
  const s = String(v)
  return s.length > 48 ? `${s.slice(0, 47)}…` : s
}

/** The first few metadata fields, for the row itself; the rest is one click away. */
function summary(row: AuditLog): { key: string; value: string }[] {
  const meta = row.metadata ?? {}
  return Object.entries(meta)
    .filter(([k]) => k !== 'name' && k !== 'send_config_json')
    .slice(0, 3)
    .map(([k, v]) => ({ key: k.replace(/_/g, ' '), value: formatValue(v) }))
}

function hasDetail(row: AuditLog) {
  return Object.keys(row.metadata ?? {}).length > 0
}

function detailText(row: AuditLog) {
  return JSON.stringify(row.metadata ?? {}, null, 2)
}
</script>

<template>
  <PageHeader title="Audit log" description="Every change made through the admin API, newest first. Entries are kept forever.">
    <template #actions>
      <button type="button" :disabled="busy" @click="load">Refresh</button>
    </template>
  </PageHeader>

  <section v-if="status === 'unsupported'" class="panel">
    <StateBlock kind="unsupported" title="This bot cannot show its audit log">
      The bot records every admin change, but this version has no <code>GET /v1/admin/audit-logs</code> to read them back.
      Update the bot to browse the log here.
    </StateBlock>
  </section>

  <section v-else class="panel">
    <div class="toolbar">
      <div class="toolbarFilters">
        <label class="toolbarLabel">
          Action
          <select v-model="action" class="selectCompact">
            <option value="">All actions</option>
            <option v-for="o in actionOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </label>
        <label class="toolbarLabel">
          Target
          <select v-model="target" class="selectCompact">
            <option value="">Everything</option>
            <option v-for="o in targetOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
          </select>
        </label>
        <button v-if="filtered" type="button" class="btnGhost btnCompact" @click="clearFilters">Clear filters</button>
      </div>
    </div>
    <div class="progressBar" :class="{ progressBarActive: busy }" role="progressbar" aria-label="Loading" :aria-busy="busy"></div>

    <StateBlock v-if="status === 'loading'" kind="loading" message="Reading the log…" />
    <StateBlock v-else-if="status === 'error'" kind="error" title="Could not load the audit log" :message="error" @retry="load" />
    <StateBlock
      v-else-if="!items.length"
      kind="empty"
      :title="filtered ? 'Nothing matches these filters' : 'Nothing recorded yet'"
      :message="filtered ? 'Try another action or target, or clear the filters.' : 'Changes made in this console show up here.'"
    />

    <template v-else>
      <div class="tableWrap">
        <table class="tableResponsive auditTable">
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Action</th>
              <th scope="col">Target</th>
              <th scope="col">Details</th>
              <th scope="col">By</th>
            </tr>
          </thead>
          <tbody>
            <template v-for="row in items" :key="row.id">
              <tr :class="{ rowOpen: expanded.has(row.id) }">
                <td data-label="When" class="nowrap cWhen"><RelTime :value="row.created_at" /></td>
                <td data-label="Action" class="cAction">
                  <span class="badge" :class="actionTone(row.action)" :title="row.action">{{ actionLabel(row.action) }}</span>
                </td>
                <td data-label="Target" class="cTarget">
                  <span class="targetCell">
                    <RouterLink v-if="targetOf(row).to" :to="targetOf(row).to!">{{ targetOf(row).label }}</RouterLink>
                    <span v-else>{{ targetOf(row).label }}</span>
                    <span v-if="targetOf(row).detail" class="itemMeta">{{ targetOf(row).detail }}</span>
                  </span>
                </td>
                <td data-label="Details" class="detailsCell cDetails">
                  <button
                    v-if="hasDetail(row)"
                    type="button"
                    class="detailToggle"
                    :aria-expanded="expanded.has(row.id)"
                    :aria-controls="`audit-${row.id}`"
                    @click="toggle(row.id)"
                  >
                    <span class="rowCaret" aria-hidden="true">{{ expanded.has(row.id) ? '▾' : '▸' }}</span>
                    <span class="metaList">
                      <span v-for="m in summary(row)" :key="m.key" class="metaItem">
                        <span class="metaKey">{{ m.key }}</span> {{ m.value }}
                      </span>
                      <span v-if="!summary(row).length" class="metaItem">details</span>
                    </span>
                  </button>
                  <span v-else class="itemMeta">—</span>
                </td>
                <td data-label="By" class="nowrap cBy">{{ actorLabel(row.actor) }}</td>
              </tr>
              <tr v-if="expanded.has(row.id)" :id="`audit-${row.id}`" class="rowDetail">
                <td colspan="5">
                  <pre class="detailPre">{{ detailText(row) }}</pre>
                </td>
              </tr>
            </template>
          </tbody>
        </table>
      </div>

      <Pagination
        :total="total"
        :offset="offset"
        :limit="limit"
        :busy="busy"
        :page-size-options="[20, 50, 100]"
        @update:offset="(v: number) => (offset = v)"
        @update:limit="(v: number) => (limit = v)"
      />
    </template>
  </section>
</template>

<style scoped>
.targetCell {
  display: inline-flex;
  flex-direction: column;
  gap: var(--sp-px);
}

.detailsCell {
  max-width: 34rem;
}

.detailToggle {
  display: inline-flex;
  align-items: flex-start;
  gap: var(--sp-1);
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  color: var(--text-muted);
  font-size: var(--fs-sm);
  font-weight: 400;
  text-align: left;
  min-height: 0;
}

.detailToggle:hover {
  color: var(--text-strong);
  background: none;
}

.metaList {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--sp-1) var(--sp-4);
}

.metaItem {
  overflow-wrap: anywhere;
}

.metaKey {
  color: var(--text-faint);
}

/* On a phone each entry is a small card: what and when on top, then the
   target, the details and who did it — not five labelled lines. */
@media (max-width: 760px) {
  .auditTable tr:not(.rowDetail) {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--sp-2) var(--sp-4);
    padding: var(--sp-4);
  }

  .auditTable tr:not(.rowDetail) > td {
    display: block;
    padding: 0;
    border: 0;
    text-align: left;
  }

  .auditTable tr:not(.rowDetail) > td::before {
    content: none;
  }

  .cAction {
    grid-row: 1;
    grid-column: 1;
  }

  .cWhen {
    grid-row: 1;
    grid-column: 2;
    font-size: var(--fs-sm);
    color: var(--text-muted);
  }

  .cTarget,
  .cDetails,
  .cBy {
    grid-column: 1 / -1;
  }

  .cBy {
    font-size: var(--fs-sm);
    color: var(--text-muted);
  }

  .auditTable tr:not(.rowDetail) > td.cBy::before {
    content: 'by ';
  }

  .targetCell {
    flex-direction: row;
    flex-wrap: wrap;
    gap: var(--sp-1) var(--sp-3);
    align-items: baseline;
  }

  .detailsCell {
    max-width: none;
  }
}
</style>
