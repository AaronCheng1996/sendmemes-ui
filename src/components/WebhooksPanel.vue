<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { useConfirm } from '../composables/useConfirm'
import { useToast } from '../composables/useToast'
import {
  createWebhook,
  deleteWebhook,
  errorMessage,
  isUnsupported,
  listWebhooks,
  testWebhook,
  updateWebhook,
} from '../services/adminApi'
import type { EventTypeSpec, Webhook } from '../types/admin'
import RelTime from './RelTime.vue'
import StateBlock from './StateBlock.vue'

/**
 * Outbound webhooks: each one is sent the bot's events in order, signed with
 * its own secret. A failing receiver holds its queue and is retried with a
 * growing wait, so nothing is skipped while it is down.
 */
const { confirm } = useConfirm()
const { pushToast } = useToast()

const state = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const loadError = ref('')
const hooks = ref<Webhook[]>([])
const eventTypes = ref<EventTypeSpec[]>([])

/** The form: a new webhook when editingId is null, else that one. */
const editingId = ref<number | null>(null)
const formName = ref('')
const formURL = ref('')
const formAll = ref(true)
const formTypes = ref<string[]>([])
const saving = ref(false)
const busyId = ref<number | null>(null)

/** A secret just made or rotated, until it is dismissed. */
const fresh = ref<{ name: string; secret: string } | null>(null)

const urlLooksValid = computed(() => /^https?:\/\/[^\s/]+/i.test(formURL.value.trim()))
const canSave = computed(
  () =>
    formName.value.trim() !== '' &&
    urlLooksValid.value &&
    (formAll.value || formTypes.value.length > 0) &&
    !saving.value,
)

async function load() {
  try {
    const res = await listWebhooks()
    hooks.value = res.items
    eventTypes.value = res.event_types
    state.value = 'ready'
  } catch (e) {
    if (isUnsupported(e)) state.value = 'unsupported'
    else {
      loadError.value = errorMessage(e)
      state.value = 'error'
    }
  }
}

function resetForm() {
  editingId.value = null
  formName.value = ''
  formURL.value = ''
  formAll.value = true
  formTypes.value = []
}

function startEdit(h: Webhook) {
  editingId.value = h.id
  formName.value = h.name
  formURL.value = h.url
  formAll.value = h.event_types.length === 0
  formTypes.value = [...h.event_types]
}

async function save() {
  if (!canSave.value) return
  saving.value = true
  const input = {
    name: formName.value.trim(),
    url: formURL.value.trim(),
    event_types: formAll.value ? [] : formTypes.value,
  }
  try {
    if (editingId.value === null) {
      const res = await createWebhook(input)
      fresh.value = { name: res.webhook.name, secret: res.secret }
      pushToast(`Added ${res.webhook.name}; it is sent events from now on`, 'success')
    } else {
      const res = await updateWebhook(editingId.value, input)
      pushToast(`Saved ${res.webhook.name}`, 'success')
    }
    resetForm()
    await load()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    saving.value = false
  }
}

async function withBusy(h: Webhook, fn: () => Promise<void>) {
  busyId.value = h.id
  try {
    await fn()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    busyId.value = null
  }
}

function toggle(h: Webhook) {
  return withBusy(h, async () => {
    await updateWebhook(h.id, { enabled: !h.enabled })
    pushToast(h.enabled ? `Paused ${h.name}` : `Resumed ${h.name}`, 'success')
    await load()
  })
}

function test(h: Webhook) {
  return withBusy(h, async () => {
    try {
      const res = await testWebhook(h.id)
      pushToast(`${h.name} answered ${res.status}`, 'success')
    } catch (e) {
      pushToast(`${h.name} did not take the ping: ${errorMessage(e)}`, 'error')
    }
  })
}

async function rotate(h: Webhook) {
  const ok = await confirm({
    title: `New secret for “${h.name}”?`,
    message: 'The old secret stops working at once: deliveries after this are signed with the new one, so update the receiver straight away.',
    confirmLabel: 'Rotate',
    danger: true,
  })
  if (!ok) return
  await withBusy(h, async () => {
    const res = await updateWebhook(h.id, { rotate_secret: true })
    if (res.secret) fresh.value = { name: res.webhook.name, secret: res.secret }
    await load()
  })
}

async function remove(h: Webhook) {
  const ok = await confirm({
    title: `Delete “${h.name}”?`,
    message: 'The receiver is sent nothing more. Events it had not been sent yet are not kept for it.',
    confirmLabel: 'Delete',
    danger: true,
  })
  if (!ok) return
  await withBusy(h, async () => {
    await deleteWebhook(h.id)
    if (editingId.value === h.id) resetForm()
    pushToast(`Deleted ${h.name}`, 'success')
    await load()
  })
}

async function copySecret() {
  if (!fresh.value) return
  try {
    await navigator.clipboard.writeText(fresh.value.secret)
    pushToast('Secret copied', 'success')
  } catch {
    pushToast('Could not copy; select the secret and copy it by hand', 'error')
  }
}

onMounted(load)
</script>

<template>
  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">Webhooks</h2>
      <p class="panelDesc">
        Have the bot POST its events — new albums and files, finished syncs and runs, alerts — to another service.
        Each body is signed with the webhook's secret (<span class="mono">X-Sendmemes-Signature</span>), events arrive
        in order, and a receiver that is down is retried until it takes them.
      </p>
    </div>

    <StateBlock v-if="state === 'loading'" kind="loading" compact message="Loading webhooks…" />
    <StateBlock v-else-if="state === 'unsupported'" kind="unsupported" compact title="Needs a newer bot">
      This bot version sends no webhooks.
    </StateBlock>
    <StateBlock v-else-if="state === 'error'" kind="error" compact title="Could not load webhooks" :message="loadError" @retry="load" />

    <template v-else>
      <div v-if="fresh" class="freshSecret" role="status">
        <p class="freshTitle">
          Signing secret for <strong>{{ fresh.name }}</strong> — copy it now, it is not shown again.
        </p>
        <div class="freshRow">
          <input class="mono freshInput" :value="fresh.secret" readonly aria-label="Webhook signing secret" @focus="($event.target as HTMLInputElement).select()" />
          <button type="button" class="btnCompact btnPrimary" @click="copySecret">Copy</button>
          <button type="button" class="btnCompact" @click="fresh = null">Done</button>
        </div>
      </div>

      <ul v-if="hooks.length" class="hookList">
        <li v-for="h in hooks" :key="h.id" class="hook" :class="{ paused: !h.enabled, failing: h.failures > 0 }">
          <div class="hookHead">
            <strong>{{ h.name }}</strong>
            <span v-if="!h.enabled" class="hookBadge">paused</span>
            <span v-else-if="h.failures > 0" class="hookBadge hookBadgeBad">failing</span>
            <span class="mono hookURL">{{ h.url }}</span>
          </div>
          <div class="hookTypes">
            <span v-if="!h.event_types.length" class="muted">every event</span>
            <span v-for="t in h.event_types" :key="t" class="typeTag mono">{{ t }}</span>
          </div>
          <p class="hookStatus">
            <template v-if="h.failures > 0">
              {{ h.failures }} failed {{ h.failures === 1 ? 'delivery' : 'deliveries' }} in a row<template v-if="h.last_status">
                (HTTP {{ h.last_status }})</template
              ><template v-if="h.last_error">: <span class="mono">{{ h.last_error }}</span></template>. Next try
              <RelTime :value="h.next_attempt_at" empty="soon" />.
            </template>
            <template v-else>
              Last delivered <RelTime :value="h.last_delivered_at" empty="never" />.
            </template>
          </p>
          <div class="row hookActions">
            <button type="button" class="btnCompact" :disabled="busyId === h.id" @click="test(h)">Send test</button>
            <button type="button" class="btnCompact" :disabled="busyId === h.id" @click="startEdit(h)">Edit</button>
            <button type="button" class="btnCompact" :disabled="busyId === h.id" @click="toggle(h)">
              {{ h.enabled ? 'Pause' : 'Resume' }}
            </button>
            <button type="button" class="btnCompact" :disabled="busyId === h.id" @click="rotate(h)">Rotate secret</button>
            <button type="button" class="btnCompact btnDanger" :disabled="busyId === h.id" @click="remove(h)">Delete</button>
          </div>
        </li>
      </ul>
      <p v-else class="muted">No webhooks yet.</p>

      <form class="hookForm" @submit.prevent="save">
        <h3 class="formTitle">{{ editingId === null ? 'Add a webhook' : `Edit “${formName || 'webhook'}”` }}</h3>
        <label class="settingsField">
          <span>Name</span>
          <input v-model="formName" maxlength="100" autocomplete="off" placeholder="e.g. home automation" />
        </label>
        <label class="settingsField">
          <span>URL</span>
          <input v-model="formURL" type="url" autocomplete="off" placeholder="https://example.com/hooks/sendmemes" />
          <span v-if="formURL.trim() && !urlLooksValid" class="fieldError">An http or https address</span>
        </label>
        <fieldset class="typeChoices">
          <legend>Send</legend>
          <label class="typeChoice">
            <input v-model="formAll" type="checkbox" />
            <span>Every event, including types added later</span>
          </label>
          <template v-if="!formAll">
            <label v-for="t in eventTypes" :key="t.type" class="typeChoice">
              <input v-model="formTypes" type="checkbox" :value="t.type" />
              <span><span class="mono">{{ t.type }}</span> — {{ t.help }}</span>
            </label>
          </template>
        </fieldset>
        <div class="row">
          <button type="submit" class="btnCompact btnPrimary" :disabled="!canSave">
            {{ saving ? 'Saving…' : editingId === null ? 'Add webhook' : 'Save' }}
          </button>
          <button v-if="editingId !== null" type="button" class="btnCompact" @click="resetForm">Cancel</button>
        </div>
      </form>
    </template>
  </section>
</template>

<style scoped>
.freshSecret {
  margin-bottom: var(--sp-6);
  padding: var(--sp-4) var(--sp-5);
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-md);
  background: var(--surface-alt);
}

.freshTitle {
  margin: 0 0 var(--sp-3);
  font-size: var(--fs-md);
}

.freshRow {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3);
  align-items: center;
}

.freshInput {
  flex: 1 1 18rem;
  min-width: 0;
}

.hookList {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  margin: 0 0 var(--sp-6);
  padding: 0;
  list-style: none;
}

.hook {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-4) var(--sp-5);
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-md);
}

.hook.paused {
  color: var(--text-muted);
}

.hookHead {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3);
  align-items: baseline;
}

.hookURL {
  overflow-wrap: anywhere;
  color: var(--text-muted);
  font-size: var(--fs-sm);
}

.hookBadge {
  padding: 0 var(--sp-2);
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
  font-size: var(--fs-xs);
}

.hookBadgeBad {
  color: var(--danger-text);
}

.typeTag {
  display: inline-block;
  margin: 0 var(--sp-2) var(--sp-1) 0;
  padding: 0 var(--sp-2);
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
  font-size: var(--fs-xs);
}

.hookStatus {
  margin: 0;
  font-size: var(--fs-sm);
}

.hook.failing .hookStatus {
  color: var(--danger-text);
}

.hookActions {
  flex-wrap: wrap;
}

.hookForm {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.formTitle {
  margin: 0;
  font-size: var(--fs-md);
}

.settingsField {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  max-width: 34rem;
}

.fieldError {
  color: var(--danger-text);
  font-size: var(--fs-sm);
}

.typeChoices {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  margin: 0;
  padding: 0;
  border: 0;
}

.typeChoices legend {
  margin-bottom: var(--sp-2);
  color: var(--text-label);
  font-size: var(--fs-md);
}

.typeChoice {
  display: flex;
  gap: var(--sp-3);
  align-items: baseline;
  font-size: var(--fs-md);
}
</style>
