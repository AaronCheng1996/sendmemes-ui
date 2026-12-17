<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import ActionMenu, { type MenuItem } from '../components/ActionMenu.vue'
import PageHeader from '../components/PageHeader.vue'
import RelTime from '../components/RelTime.vue'
import StateBlock from '../components/StateBlock.vue'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import { useConfirm } from '../composables/useConfirm'
import { useJobs } from '../composables/useJobs'
import { useToast } from '../composables/useToast'
import { backfillCatalog, deleteRule, errorMessage, listRules, testRule, updateRule } from '../services/adminApi'
import type { DeliveryRule } from '../types/admin'
import { filterLabel, isTimed, ruleToInput, triggerLabel } from '../utils/rules'
import { ruleSendModeLabel } from '../utils/sendModes'

const router = useRouter()
const { pushToast } = useToast()
const { confirm } = useConfirm()
const { start: startJobs } = useJobs()

const rules = ref<DeliveryRule[]>([])
const loading = ref(true)
const loadError = ref('')
/** Rule ids with a request in flight, so their controls disable on their own. */
const pendingIds = ref<Set<number>>(new Set())

async function refresh() {
  loadError.value = ''
  try {
    rules.value = await listRules()
  } catch (e) {
    loadError.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}

// Timed rules first, soonest next run first; event rules after, by id.
const timed = computed(() =>
  rules.value
    .filter((r) => isTimed(r.trigger_type))
    .sort((a, b) => {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1
      const na = a.next_run_at ? new Date(a.next_run_at).getTime() : Infinity
      const nb = b.next_run_at ? new Date(b.next_run_at).getTime() : Infinity
      return na - nb || a.id - b.id
    }),
)
const onEvent = computed(() => rules.value.filter((r) => !isTimed(r.trigger_type)).sort((a, b) => a.id - b.id))

const sections = computed(() => [
  { key: 'timed', title: 'On a schedule', desc: 'Album sends and digests, posted at their interval.', rules: timed.value },
  { key: 'event', title: 'On new content', desc: 'Posted by a sync when it discovers albums or files; album catalogs keep a forum post per album.', rules: onEvent.value },
])

function ruleName(r: DeliveryRule) {
  return r.name || `Rule #${r.id}`
}

function setPending(id: number, on: boolean) {
  const next = new Set(pendingIds.value)
  if (on) next.add(id)
  else next.delete(id)
  pendingIds.value = next
}

async function onToggle(r: DeliveryRule, enabled: boolean) {
  setPending(r.id, true)
  const before = r.enabled
  r.enabled = enabled // optimistic: the switch should not lag behind the click
  try {
    const saved = await updateRule(r.id, { ...ruleToInput(r), enabled })
    Object.assign(r, saved)
    pushToast(`${ruleName(r)} ${enabled ? 'enabled' : 'paused'}`, 'success')
  } catch (e) {
    r.enabled = before
    pushToast(errorMessage(e), 'error')
  } finally {
    setPending(r.id, false)
  }
}

async function onTest(r: DeliveryRule) {
  setPending(r.id, true)
  try {
    await testRule(r.id)
    pushToast(`Test post for ${ruleName(r)} queued — it runs in the background`, 'info')
    startJobs()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    setPending(r.id, false)
  }
}

async function onBackfill(r: DeliveryRule) {
  const ok = await confirm({
    title: `Post the existing albums for ${ruleName(r)}?`,
    message:
      'Every album in scope without a post gets one in the forum, oldest first, about one every few seconds and without notifications. Albums that already have a post are left alone.',
    confirmLabel: 'Post them',
  })
  if (!ok) return
  setPending(r.id, true)
  try {
    await backfillCatalog(r.id)
    pushToast(`Catalog backfill for ${ruleName(r)} queued — it runs in the background`, 'info')
    startJobs()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    setPending(r.id, false)
  }
}

async function onDelete(r: DeliveryRule) {
  const ok = await confirm({
    title: `Delete ${ruleName(r)}?`,
    message: `It stops posting to channel ${r.channel_id} right away. This cannot be undone — pausing it keeps the settings instead.`,
    confirmLabel: 'Delete rule',
    danger: true,
  })
  if (!ok) return
  setPending(r.id, true)
  try {
    await deleteRule(r.id)
    rules.value = rules.value.filter((x) => x.id !== r.id)
    pushToast(`${ruleName(r)} deleted`, 'success')
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    setPending(r.id, false)
  }
}

function menuFor(r: DeliveryRule): MenuItem[] {
  const items: MenuItem[] = [
    { label: 'Edit', onSelect: () => router.push(`/schedule/${r.id}`) },
    { label: 'Duplicate', onSelect: () => router.push({ path: '/schedule/new', query: { from: String(r.id) } }) },
  ]
  if (r.trigger_type === 'catalog') items.push({ label: 'Post existing albums…', onSelect: () => void onBackfill(r) })
  items.push({ label: 'Delete…', danger: true, separated: true, onSelect: () => void onDelete(r) })
  return items
}

onMounted(refresh)
</script>

<template>
  <PageHeader
    title="Schedule"
    description="Delivery rules decide what gets posted where. Edits take effect within about 30 seconds."
  >
    <template #actions>
      <button type="button" class="btnCompact" :disabled="loading" @click="refresh">Refresh</button>
      <RouterLink to="/schedule/new" class="btn btnCompact btnPrimary">New rule</RouterLink>
    </template>
  </PageHeader>

  <section v-if="loading" class="panel"><StateBlock kind="loading" title="Loading rules…" /></section>
  <section v-else-if="loadError" class="panel"><StateBlock kind="error" title="Could not load the rules" :message="loadError" @retry="refresh" /></section>
  <section v-else-if="rules.length === 0" class="panel">
    <StateBlock kind="empty" title="No delivery rules yet">
      A rule posts albums to a Discord channel on a timer, or announces what a sync finds.
      <RouterLink to="/schedule/new">Create the first one</RouterLink>.
    </StateBlock>
  </section>

  <template v-else>
    <section v-for="s in sections" v-show="s.rules.length" :key="s.key" class="panel">
      <div class="panelHeader">
        <h2 class="panelTitle">{{ s.title }}</h2>
        <p class="panelDesc">{{ s.desc }}</p>
      </div>
      <table class="tableResponsive rulesTable">
        <thead>
          <tr>
            <th class="colSwitch"><span class="srOnly">Enabled</span></th>
            <th>Rule</th>
            <th v-if="s.key === 'timed'">When</th>
            <th>Albums</th>
            <th v-if="s.key === 'timed'">Draw</th>
            <th class="colActions"><span class="srOnly">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in s.rules" :key="r.id" :class="{ ruleOff: !r.enabled }">
            <td class="colSwitch" data-label="Enabled">
              <ToggleSwitch
                :model-value="r.enabled"
                :label="r.enabled ? `Pause ${ruleName(r)}` : `Enable ${ruleName(r)}`"
                hide-label
                :disabled="pendingIds.has(r.id)"
                @update:model-value="(v: boolean) => onToggle(r, v)"
              />
            </td>
            <td data-label="Rule">
              <div class="cellStack">
                <RouterLink :to="`/schedule/${r.id}`" class="itemTitle">{{ ruleName(r) }}</RouterLink>
                <div class="ruleMeta">
                  <span class="badge" :class="r.trigger_type === 'digest' ? 'badgeAccent' : 'badgeInfo'">{{ triggerLabel(r.trigger_type) }}</span>
                  <span class="mono" title="Channel id">#{{ r.channel_id }}</span>
                  <span v-if="!r.enabled" class="badge badgeMuted">paused</span>
                </div>
              </div>
            </td>
            <td v-if="s.key === 'timed'" data-label="When">
              <div class="cellStack">
                <span class="whenText">{{ r.schedule_description || r.send_interval || '—' }}</span>
                <span v-if="r.enabled && r.next_run_at" class="itemMeta">next <RelTime :value="r.next_run_at" /></span>
                <span v-else-if="!r.enabled" class="itemMeta">not running</span>
              </div>
            </td>
            <td data-label="Albums" class="scopeCell">{{ filterLabel(r.album_filter) }}</td>
            <td v-if="s.key === 'timed'" data-label="Draw">
              <div v-if="r.trigger_type === 'scheduled'" class="cellStack">
                <span>{{ r.selection === 'rating' ? 'Weighted by rating' : 'Uniform' }}</span>
                <span class="itemMeta">skips the last {{ r.history_size }} sent</span>
                <span class="itemMeta" title="Post format">format: {{ ruleSendModeLabel(r.send_mode) }}</span>
              </div>
              <span v-else class="itemMeta">—</span>
            </td>
            <td class="colActions">
              <div class="rowActions">
                <button
                  type="button"
                  class="btnCompact"
                  :disabled="pendingIds.has(r.id)"
                  :title="
                    r.trigger_type === 'digest'
                      ? 'Post this digest now, marked [TEST]'
                      : r.trigger_type === 'catalog'
                        ? 'Open a preview post in the forum, marked [TEST]'
                        : 'Post a preview styled by this rule, marked [TEST]'
                  "
                  @click="onTest(r)"
                >
                  Test
                </button>
                <RouterLink :to="`/schedule/${r.id}`" class="btn btnCompact">Edit</RouterLink>
                <ActionMenu :items="menuFor(r)" :label="`More actions for ${ruleName(r)}`" />
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </section>
  </template>
</template>

<style scoped>
.colSwitch {
  width: 1%;
  vertical-align: middle;
}

.rulesTable td {
  vertical-align: middle;
}

.cellStack {
  display: flex;
  flex-direction: column;
  gap: var(--sp-1);
  min-width: 0;
}

.ruleMeta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2);
  margin-top: var(--sp-1);
  color: var(--text-muted);
}

.scopeCell {
  font-size: var(--fs-sm);
  color: var(--text-muted);
  overflow-wrap: anywhere;
  max-width: 18rem;
}

.ruleOff .itemTitle,
.ruleOff .whenText {
  color: var(--text-muted);
}

@media (max-width: 760px) {
  .cellStack {
    align-items: flex-end;
  }

  .ruleMeta {
    justify-content: flex-end;
  }

  .scopeCell {
    max-width: none;
  }

  .colSwitch {
    width: 100%;
  }
}
</style>
