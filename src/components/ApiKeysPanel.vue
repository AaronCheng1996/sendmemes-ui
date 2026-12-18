<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { useConfirm } from '../composables/useConfirm'
import { useToast } from '../composables/useToast'
import { createAPIKey, errorMessage, isUnsupported, listAPIKeys, revokeAPIKey } from '../services/adminApi'
import type { APIKey, APIScopeSpec } from '../types/admin'
import RelTime from './RelTime.vue'
import StateBlock from './StateBlock.vue'

/**
 * Per-client API keys: one key per external client, each opening only the
 * scopes it calls. A secret is shown once, right after it is made; the bot
 * keeps only its hash.
 */
const { confirm } = useConfirm()
const { pushToast } = useToast()

const state = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const loadError = ref('')
const keys = ref<APIKey[]>([])
const scopes = ref<APIScopeSpec[]>([])

const newName = ref('')
const newScopes = ref<string[]>([])
const creating = ref(false)
/** The secret just made, until it is dismissed. */
const fresh = ref<{ name: string; secret: string } | null>(null)

const canCreate = computed(() => newName.value.trim() !== '' && newScopes.value.length > 0 && !creating.value)

async function load() {
  try {
    const res = await listAPIKeys()
    keys.value = res.items
    scopes.value = res.scopes
    state.value = 'ready'
  } catch (e) {
    if (isUnsupported(e)) state.value = 'unsupported'
    else {
      loadError.value = errorMessage(e)
      state.value = 'error'
    }
  }
}

async function create() {
  if (!canCreate.value) return
  creating.value = true
  try {
    const res = await createAPIKey(newName.value.trim(), newScopes.value)
    fresh.value = { name: res.key.name, secret: res.secret }
    newName.value = ''
    newScopes.value = []
    await load()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    creating.value = false
  }
}

async function copySecret() {
  if (!fresh.value) return
  try {
    await navigator.clipboard.writeText(fresh.value.secret)
    pushToast('Key copied', 'success')
  } catch {
    pushToast('Could not copy; select the key and copy it by hand', 'error')
  }
}

async function revoke(k: APIKey) {
  const ok = await confirm({
    title: `Revoke “${k.name}”?`,
    message: 'Every request made with this key is refused from now on. A revoked key cannot be restored; make a new one instead.',
    confirmLabel: 'Revoke',
    danger: true,
  })
  if (!ok) return
  try {
    await revokeAPIKey(k.id)
    pushToast(`Revoked ${k.name}`, 'success')
    await load()
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  }
}

onMounted(load)
</script>

<template>
  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">API keys</h2>
      <p class="panelDesc">
        One key per external client — the crawler, the OCR reader, a plugin — each opening only what it calls. The
        ingest key above keeps working beside these, so clients can move over one at a time.
      </p>
    </div>

    <StateBlock v-if="state === 'loading'" kind="loading" compact message="Loading API keys…" />
    <StateBlock v-else-if="state === 'unsupported'" kind="unsupported" compact title="Needs a newer bot">
      This bot version has only the single ingest key.
    </StateBlock>
    <StateBlock v-else-if="state === 'error'" kind="error" compact title="Could not load API keys" :message="loadError" @retry="load" />

    <template v-else>
      <div v-if="fresh" class="freshKey" role="status">
        <p class="freshTitle">Key for <strong>{{ fresh.name }}</strong> — copy it now, it is not shown again.</p>
        <div class="freshRow">
          <input class="mono freshSecret" :value="fresh.secret" readonly aria-label="New API key" @focus="($event.target as HTMLInputElement).select()" />
          <button type="button" class="btnCompact btnPrimary" @click="copySecret">Copy</button>
          <button type="button" class="btnCompact" @click="fresh = null">Done</button>
        </div>
      </div>

      <table v-if="keys.length" class="keysTable">
        <thead>
          <tr>
            <th>Name</th>
            <th>Key</th>
            <th>Scopes</th>
            <th>Created</th>
            <th>Last used</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="k in keys" :key="k.id" :class="{ revoked: k.revoked_at }">
            <td>{{ k.name }}</td>
            <td class="mono">{{ k.prefix }}…</td>
            <td>
              <span v-for="s in k.scopes" :key="s" class="scopeTag mono">{{ s }}</span>
            </td>
            <td><RelTime :value="k.created_at" /></td>
            <td><RelTime :value="k.last_used_at" empty="never" /></td>
            <td class="keyActions">
              <span v-if="k.revoked_at" class="muted">revoked <RelTime :value="k.revoked_at" /></span>
              <button v-else type="button" class="btnCompact btnDanger" @click="revoke(k)">Revoke</button>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="muted">No per-client keys yet.</p>

      <form class="newKey" @submit.prevent="create">
        <label class="settingsField">
          <span>New key for</span>
          <input v-model="newName" maxlength="100" autocomplete="off" placeholder="e.g. crawler on the NAS" />
        </label>
        <fieldset class="scopeChoices">
          <legend>May</legend>
          <label v-for="s in scopes" :key="s.scope" class="scopeChoice">
            <input v-model="newScopes" type="checkbox" :value="s.scope" />
            <span><span class="mono">{{ s.scope }}</span> — {{ s.help }}</span>
          </label>
        </fieldset>
        <div class="row">
          <button type="submit" class="btnCompact btnPrimary" :disabled="!canCreate">
            {{ creating ? 'Creating…' : 'Create key' }}
          </button>
        </div>
      </form>
    </template>
  </section>
</template>

<style scoped>
.freshKey {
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

.freshSecret {
  flex: 1 1 18rem;
  min-width: 0;
}

.keysTable {
  width: 100%;
  margin-bottom: var(--sp-6);
}

.keysTable tr.revoked td {
  color: var(--text-muted);
}

.scopeTag {
  display: inline-block;
  margin: 0 var(--sp-2) var(--sp-1) 0;
  padding: 0 var(--sp-2);
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
  font-size: var(--fs-xs);
}

.keyActions {
  text-align: right;
  white-space: nowrap;
}

.settingsField {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  max-width: 34rem;
}

.newKey {
  display: flex;
  flex-direction: column;
  gap: var(--sp-4);
}

.scopeChoices {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  margin: 0;
  padding: 0;
  border: 0;
}

.scopeChoices legend {
  margin-bottom: var(--sp-2);
  color: var(--text-label);
  font-size: var(--fs-md);
}

.scopeChoice {
  display: flex;
  gap: var(--sp-3);
  align-items: baseline;
  font-size: var(--fs-md);
}
</style>
