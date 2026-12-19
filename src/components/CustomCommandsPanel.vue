<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { useConfirm } from '../composables/useConfirm'
import { useToast } from '../composables/useToast'
import {
  createCustomCommand,
  deleteCustomCommand,
  errorMessage,
  isUnsupported,
  listCustomCommands,
  testCustomCommand,
  updateCustomCommand,
} from '../services/adminApi'
import type { CustomCommand } from '../types/admin'
import RelTime from './RelTime.vue'
import StateBlock from './StateBlock.vue'

/**
 * Discord commands the bot does not answer itself: each call is posted,
 * signed, to the command's URL, and what the service answers is posted back.
 * The bot re-registers its slash commands after every change here.
 */
const { confirm } = useConfirm()
const { pushToast } = useToast()

const state = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const loadError = ref('')
const cmds = ref<CustomCommand[]>([])
const max = ref(50)

/** The form: a new command when editingId is null, else that one. */
const editingId = ref<number | null>(null)
const formName = ref('')
const formDescription = ref('')
const formURL = ref('')
const formInput = ref('')
const formInputRequired = ref(false)
const formManage = ref(false)
const saving = ref(false)
const busyId = ref<number | null>(null)

/** A secret just made or rotated, until it is dismissed. */
const fresh = ref<{ name: string; secret: string } | null>(null)

/** The last test's answer, shown under its command. */
const lastTest = ref<{ id: number; content: string } | null>(null)

const nameValue = computed(() => formName.value.trim().toLowerCase())
const nameLooksValid = computed(() => /^[a-z0-9_-]{1,32}$/.test(nameValue.value))
const urlLooksValid = computed(() => /^https?:\/\/[^\s/]+/i.test(formURL.value.trim()))
const descriptionLength = computed(() => [...formDescription.value.trim()].length)
const canSave = computed(
  () =>
    nameLooksValid.value &&
    descriptionLength.value > 0 &&
    descriptionLength.value <= 100 &&
    [...formInput.value.trim()].length <= 100 &&
    urlLooksValid.value &&
    !saving.value,
)
const atLimit = computed(() => editingId.value === null && cmds.value.length >= max.value)

async function load() {
  try {
    const res = await listCustomCommands()
    cmds.value = res.items
    max.value = res.max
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
  formDescription.value = ''
  formURL.value = ''
  formInput.value = ''
  formInputRequired.value = false
  formManage.value = false
}

function startEdit(c: CustomCommand) {
  editingId.value = c.id
  formName.value = c.name
  formDescription.value = c.description
  formURL.value = c.url
  formInput.value = c.input
  formInputRequired.value = c.input_required
  formManage.value = c.manage
}

async function save() {
  if (!canSave.value || atLimit.value) return
  saving.value = true
  const input = {
    name: nameValue.value,
    description: formDescription.value.trim(),
    url: formURL.value.trim(),
    input: formInput.value.trim(),
    input_required: formInput.value.trim() !== '' && formInputRequired.value,
    manage: formManage.value,
  }
  try {
    if (editingId.value === null) {
      const res = await createCustomCommand(input)
      fresh.value = { name: res.command.name, secret: res.secret }
      pushToast(`Added /${res.command.name}; Discord lists it within seconds`, 'success')
    } else {
      const res = await updateCustomCommand(editingId.value, input)
      pushToast(`Saved /${res.command.name}`, 'success')
    }
    resetForm()
    await load()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    saving.value = false
  }
}

async function withBusy(c: CustomCommand, fn: () => Promise<void>) {
  busyId.value = c.id
  try {
    await fn()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    busyId.value = null
  }
}

function toggle(c: CustomCommand) {
  return withBusy(c, async () => {
    await updateCustomCommand(c.id, { enabled: !c.enabled })
    pushToast(c.enabled ? `Turned /${c.name} off` : `Turned /${c.name} on`, 'success')
    await load()
  })
}

function test(c: CustomCommand) {
  return withBusy(c, async () => {
    try {
      const res = await testCustomCommand(c.id)
      lastTest.value = { id: c.id, content: res.content }
      pushToast(`/${c.name} answered ${res.status}`, 'success')
    } catch (e) {
      lastTest.value = null
      pushToast(`/${c.name} did not answer properly: ${errorMessage(e)}`, 'error')
    }
    await load()
  })
}

async function rotate(c: CustomCommand) {
  const ok = await confirm({
    title: `New secret for /${c.name}?`,
    message: 'The old secret stops working at once: calls after this are signed with the new one, so update the service straight away.',
    confirmLabel: 'Rotate',
    danger: true,
  })
  if (!ok) return
  await withBusy(c, async () => {
    const res = await updateCustomCommand(c.id, { rotate_secret: true })
    if (res.secret) fresh.value = { name: res.command.name, secret: res.secret }
    await load()
  })
}

async function remove(c: CustomCommand) {
  const ok = await confirm({
    title: `Delete /${c.name}?`,
    message: 'Discord stops offering it within seconds. The service itself is not touched.',
    confirmLabel: 'Delete',
    danger: true,
  })
  if (!ok) return
  await withBusy(c, async () => {
    await deleteCustomCommand(c.id)
    if (editingId.value === c.id) resetForm()
    if (lastTest.value?.id === c.id) lastTest.value = null
    pushToast(`Deleted /${c.name}`, 'success')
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
      <h2 class="panelTitle">Custom commands</h2>
      <p class="panelDesc">
        Add Discord commands that another service answers. Each runs as <span class="mono">/name</span> and
        <span class="mono">!name</span>; the bot posts the call, signed with the command's secret
        (<span class="mono">X-Sendmemes-Signature</span>), to its URL and posts back the answer: JSON
        <span class="mono">{"content": "…"}</span> or plain text, within 10 seconds.
      </p>
    </div>

    <StateBlock v-if="state === 'loading'" kind="loading" compact message="Loading commands…" />
    <StateBlock v-else-if="state === 'unsupported'" kind="unsupported" compact title="Needs a newer bot">
      This bot version has no custom commands.
    </StateBlock>
    <StateBlock v-else-if="state === 'error'" kind="error" compact title="Could not load commands" :message="loadError" @retry="load" />

    <template v-else>
      <div v-if="fresh" class="freshSecret" role="status">
        <p class="freshTitle">
          Signing secret for <strong>/{{ fresh.name }}</strong> — copy it now, it is not shown again.
        </p>
        <div class="freshRow">
          <input class="mono freshInput" :value="fresh.secret" readonly aria-label="Command signing secret" @focus="($event.target as HTMLInputElement).select()" />
          <button type="button" class="btnCompact btnPrimary" @click="copySecret">Copy</button>
          <button type="button" class="btnCompact" @click="fresh = null">Done</button>
        </div>
      </div>

      <ul v-if="cmds.length" class="cmdList">
        <li v-for="c in cmds" :key="c.id" class="cmd" :class="{ off: !c.enabled, failing: !!c.last_error }">
          <div class="cmdHead">
            <strong class="mono">/{{ c.name }}</strong>
            <span v-if="!c.enabled" class="cmdBadge">off</span>
            <span v-if="c.manage" class="cmdBadge">Manage Channels</span>
            <span class="cmdDesc">{{ c.description }}</span>
          </div>
          <span class="mono cmdURL">{{ c.url }}</span>
          <p v-if="c.input" class="cmdInput">
            Takes <span class="mono">input</span> ({{ c.input_required ? 'required' : 'optional' }}): {{ c.input }}
          </p>
          <p class="cmdStatus">
            <template v-if="c.last_called_at">
              Last called <RelTime :value="c.last_called_at" /><template v-if="c.last_status"> (HTTP {{ c.last_status }})</template
              ><template v-if="c.last_error">: <span class="mono">{{ c.last_error }}</span></template>.
            </template>
            <template v-else>Never called.</template>
          </p>
          <blockquote v-if="lastTest?.id === c.id" class="cmdAnswer">
            {{ lastTest.content || 'Done.' }}
          </blockquote>
          <div class="row cmdActions">
            <button type="button" class="btnCompact" :disabled="busyId === c.id" @click="test(c)">Test</button>
            <button type="button" class="btnCompact" :disabled="busyId === c.id" @click="startEdit(c)">Edit</button>
            <button type="button" class="btnCompact" :disabled="busyId === c.id" @click="toggle(c)">
              {{ c.enabled ? 'Turn off' : 'Turn on' }}
            </button>
            <button type="button" class="btnCompact" :disabled="busyId === c.id" @click="rotate(c)">Rotate secret</button>
            <button type="button" class="btnCompact btnDanger" :disabled="busyId === c.id" @click="remove(c)">Delete</button>
          </div>
        </li>
      </ul>
      <p v-else class="muted">No custom commands yet.</p>

      <form class="cmdForm" @submit.prevent="save">
        <h3 class="formTitle">{{ editingId === null ? 'Add a command' : `Edit /${nameValue || 'command'}` }}</h3>
        <p v-if="atLimit" class="fieldHint">All {{ max }} commands are in use; delete one to add another.</p>
        <label class="settingsField">
          <span>Name</span>
          <input v-model="formName" maxlength="32" autocomplete="off" placeholder="e.g. weather" />
          <span v-if="formName.trim() && !nameLooksValid" class="fieldError">Lower-case letters, digits, - and _ only, up to 32</span>
          <span v-else class="fieldHint">It cannot be one of the bot's own commands.</span>
        </label>
        <label class="settingsField">
          <span>Description</span>
          <input v-model="formDescription" maxlength="100" autocomplete="off" placeholder="Shown in Discord's command list" />
        </label>
        <label class="settingsField">
          <span>URL</span>
          <input v-model="formURL" type="url" autocomplete="off" placeholder="https://example.com/commands/weather" />
          <span v-if="formURL.trim() && !urlLooksValid" class="fieldError">An http or https address</span>
        </label>
        <label class="settingsField">
          <span>Input</span>
          <input v-model="formInput" maxlength="100" autocomplete="off" placeholder="e.g. Which city (leave empty for none)" />
          <span class="fieldHint">Describes the one text argument it takes; the <span class="mono">!</span> form reads the rest of the line.</span>
        </label>
        <label v-if="formInput.trim()" class="checkField">
          <input v-model="formInputRequired" type="checkbox" />
          <span>The input is required</span>
        </label>
        <label class="checkField">
          <input v-model="formManage" type="checkbox" />
          <span>Only members with Manage Channels may run it</span>
        </label>
        <div class="row">
          <button type="submit" class="btnCompact btnPrimary" :disabled="!canSave || atLimit">
            {{ saving ? 'Saving…' : editingId === null ? 'Add command' : 'Save' }}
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

.cmdList {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
  margin: 0 0 var(--sp-6);
  padding: 0;
  list-style: none;
}

.cmd {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  padding: var(--sp-4) var(--sp-5);
  border: 1px solid var(--border-accent);
  border-radius: var(--radius-md);
}

.cmd.off {
  color: var(--text-muted);
}

.cmdHead {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-3);
  align-items: baseline;
}

.cmdDesc {
  font-size: var(--fs-md);
}

.cmdURL {
  overflow-wrap: anywhere;
  color: var(--text-muted);
  font-size: var(--fs-sm);
}

.cmdBadge {
  padding: 0 var(--sp-2);
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
  font-size: var(--fs-xs);
}

.cmdInput,
.cmdStatus {
  margin: 0;
  font-size: var(--fs-sm);
}

.cmd.failing .cmdStatus {
  color: var(--danger-text);
}

.cmdAnswer {
  margin: 0;
  padding: var(--sp-2) var(--sp-4);
  border-left: 3px solid var(--border-accent);
  background: var(--surface-alt);
  font-size: var(--fs-sm);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.cmdActions {
  flex-wrap: wrap;
}

.cmdForm {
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

.checkField {
  display: flex;
  gap: var(--sp-3);
  align-items: baseline;
  font-size: var(--fs-md);
}
</style>
