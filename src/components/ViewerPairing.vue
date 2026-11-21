<script setup lang="ts">
import qrcode from 'qrcode-generator'
import { computed, onMounted, ref, watch } from 'vue'

import { useToast } from '../composables/useToast'
import { clearViewerKey, getViewerKeyStatus, rotateViewerKey, type ViewerKeyStatus } from '../services/adminApi'

/*
 * Pairs a phone with the viewer. The viewer key is write-only like the ingest
 * key, with one exception: the rotation that generates it returns it once, so
 * this panel can turn it into a pairing link and QR code. The key lives only
 * in this component's memory and is gone when the page is left.
 */

const { pushToast } = useToast()

const VIEWER_URL_KEY = 'sendmemes_ui_viewer_url'

function readStoredUrl(): string {
  try {
    return localStorage.getItem(VIEWER_URL_KEY) ?? ''
  } catch {
    return ''
  }
}

const status = ref<ViewerKeyStatus | null>(null)
const busy = ref(false)
const confirming = ref<'rotate' | 'clear' | null>(null)
const freshKey = ref('')
const viewerUrl = ref(readStoredUrl() || `${location.origin}/m`)

watch(viewerUrl, (v) => {
  try {
    localStorage.setItem(VIEWER_URL_KEY, v.trim())
  } catch {
    // Remembering the address is a convenience; the field still works.
  }
})

const normalizedViewerUrl = computed(() => viewerUrl.value.trim().replace(/\/+$/, ''))

/** The API is expected on the viewer's own host (one HTTPS origin for both). */
const apiOrigin = computed(() => {
  try {
    return new URL(normalizedViewerUrl.value).origin
  } catch {
    return ''
  }
})

const pairingLink = computed(() => {
  if (!freshKey.value || !apiOrigin.value) return ''
  const payload = btoa(JSON.stringify({ api: apiOrigin.value, key: freshKey.value }))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
  return `${normalizedViewerUrl.value}/#pair=${payload}`
})

const qrSvg = computed(() => {
  if (!pairingLink.value) return ''
  const qr = qrcode(0, 'M')
  qr.addData(pairingLink.value)
  qr.make()
  return qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true })
})

const statusText = computed(() => {
  if (!status.value) return 'unknown'
  if (status.value.stored) return 'a key generated here is in use'
  if (status.value.configured) return 'set from VIEWER_API_KEY in the environment'
  return 'not set — the phone viewer refuses every request'
})

async function loadStatus() {
  try {
    status.value = await getViewerKeyStatus()
  } catch {
    status.value = null
  }
}

async function rotate() {
  busy.value = true
  confirming.value = null
  try {
    const res = await rotateViewerKey()
    freshKey.value = res.key
    status.value = { configured: res.configured, stored: res.stored }
    pushToast('New viewer key generated. Scan the code on your phone.', 'success')
  } catch (e) {
    pushToast(e instanceof Error ? e.message : 'Could not generate a viewer key', 'error')
  } finally {
    busy.value = false
  }
}

async function clear() {
  busy.value = true
  confirming.value = null
  try {
    status.value = await clearViewerKey()
    freshKey.value = ''
    pushToast(status.value.configured ? 'Stored key removed; VIEWER_API_KEY is in force' : 'Viewer key removed', 'success')
  } catch (e) {
    pushToast(e instanceof Error ? e.message : 'Could not remove the viewer key', 'error')
  } finally {
    busy.value = false
  }
}

async function copyLink() {
  try {
    await navigator.clipboard.writeText(pairingLink.value)
    pushToast('Pairing link copied', 'success')
  } catch {
    pushToast('Copy failed; select the link and copy it by hand', 'error')
  }
}

onMounted(loadStatus)
</script>

<template>
  <section class="panel settingsSection">
    <h3 class="subheading">Phone viewer</h3>
    <p class="muted">
      A read-only app for browsing the library on a phone, served at <code>/m/</code>. Its key can list and open
      albums and like them, nothing else.
    </p>

    <p class="muted">
      Viewer key: <strong>{{ statusText }}</strong>
    </p>

    <label class="field">
      Viewer address
      <input v-model="viewerUrl" type="url" placeholder="https://your-host:9443/m" spellcheck="false" />
      <span class="hint">
        Where the phone opens the viewer, <code>/m</code> included. Use the address that works away from home, not a
        LAN one. The pairing link assumes the API answers on the same host.
      </span>
    </label>

    <div v-if="pairingLink" class="pairing">
      <!-- eslint-disable-next-line vue/no-v-html -- SVG built locally from the link -->
      <div class="qr" role="img" aria-label="Pairing QR code" v-html="qrSvg" />
      <div class="pairingText">
        <p class="muted">
          Scan with the phone's camera, or open the link on it. The phone keeps the key; this page forgets it once you
          leave.
        </p>
        <input class="linkField" :value="pairingLink" readonly aria-label="Pairing link" @focus="($event.target as HTMLInputElement).select()" />
        <div class="row">
          <button type="button" class="btnCompact" @click="copyLink">Copy link</button>
        </div>
      </div>
    </div>

    <div v-if="confirming" class="confirm" role="alert">
      <span v-if="confirming === 'rotate'">
        {{ status?.stored ? 'A new key disconnects every phone paired with the current one.' : 'Generate a key and use it instead of VIEWER_API_KEY?' }}
      </span>
      <span v-else>Remove the stored key? Phones fall back to VIEWER_API_KEY if it is set, and lose access if not.</span>
      <button
        type="button"
        class="btnCompact"
        :class="confirming === 'rotate' ? 'btnPrimary' : 'btnDanger'"
        :disabled="busy"
        @click="confirming === 'rotate' ? rotate() : clear()"
      >
        {{ confirming === 'rotate' ? 'Generate' : 'Remove' }}
      </button>
      <button type="button" class="btnCompact" :disabled="busy" @click="confirming = null">Cancel</button>
    </div>

    <div v-else class="row">
      <button type="button" class="btnCompact btnPrimary" :disabled="busy" @click="confirming = 'rotate'">
        {{ status?.stored ? 'Rotate key and pair a phone' : 'Generate key and pair a phone' }}
      </button>
      <button v-if="status?.stored" type="button" class="btnCompact btnDanger" :disabled="busy" @click="confirming = 'clear'">
        Remove stored key
      </button>
    </div>
  </section>
</template>

<style scoped>
.settingsSection h3.subheading {
  margin-top: 0;
}

.field {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  max-width: 34rem;
  margin-bottom: var(--sp-5);
}

.hint {
  font-weight: 400;
  font-size: var(--fs-xs);
  color: var(--text-muted);
}

.pairing {
  display: flex;
  flex-wrap: wrap;
  gap: var(--sp-6);
  align-items: flex-start;
  margin-bottom: var(--sp-5);
}

/* A QR code must stay dark-on-light to scan, whatever the theme; the SVG
   paints its own white quiet zone. */
.qr {
  width: 12rem;
  flex: none;
  border-radius: var(--radius-sm);
  overflow: hidden;
}

.qr :deep(svg) {
  display: block;
  width: 100%;
  height: auto;
}

.pairingText {
  flex: 1;
  min-width: 14rem;
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}

.pairingText .muted {
  margin: 0;
}

.linkField {
  width: 100%;
  font-family: ui-monospace, monospace;
  font-size: var(--fs-xs);
}

.confirm {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-3);
  padding: var(--sp-4) var(--sp-5);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  background: var(--surface-alt);
}
</style>
