import { computed, ref } from 'vue'

/*
 * The viewer's connection: which server, and the read-only key for it.
 *
 * Unlike the dashboard's admin key (sessionStorage, gone with the tab), this
 * one is kept in localStorage on purpose. It can only read the library, and a
 * phone app that asks for a key every time it is reopened is not usable.
 */

const KEY_API = 'sendmemes_viewer_api'
const KEY_SECRET = 'sendmemes_viewer_key'

function read(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}

function write(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch {
    // Private mode or blocked storage: the session still works until reload.
  }
}

/** Same origin is the default: the intended deployment serves /m/ and /v1/ from one host. */
function defaultApiBase(): string {
  return typeof location !== 'undefined' ? location.origin : ''
}

const apiBase = ref(read(KEY_API) || defaultApiBase())
const viewerKey = ref(read(KEY_SECRET))

export const normalizedBase = computed(() => apiBase.value.trim().replace(/\/+$/, ''))
export const isConnected = computed(() => viewerKey.value.trim().length > 0)

export function currentKey(): string {
  return viewerKey.value.trim()
}

export function connect(base: string, key: string) {
  apiBase.value = base.trim() || defaultApiBase()
  viewerKey.value = key.trim()
  write(KEY_API, apiBase.value)
  write(KEY_SECRET, viewerKey.value)
}

export function disconnect() {
  viewerKey.value = ''
  write(KEY_SECRET, '')
}

export function useSession() {
  return { apiBase, normalizedBase, isConnected, connect, disconnect }
}

/**
 * Pairing links carry the connection in the URL fragment —
 * /m/#pair=<base64url of {"api": "...", "key": "..."}> — so a phone can be set
 * up by opening one link instead of typing a key. The fragment never reaches
 * the server or its access log, and it is stripped from the address bar as
 * soon as it has been read.
 */
export function consumePairingLink(): boolean {
  const hash = location.hash
  if (!hash.startsWith('#pair=')) return false
  try {
    const b64 = hash.slice('#pair='.length).replace(/-/g, '+').replace(/_/g, '/')
    const parsed = JSON.parse(atob(b64)) as { api?: string; key?: string }
    if (!parsed.key) return false
    connect(parsed.api ?? '', parsed.key)
    return true
  } catch {
    return false
  } finally {
    history.replaceState(null, '', location.pathname + location.search)
  }
}

/** Builds the link consumePairingLink reads, for the dashboard to show as a QR code. */
export function pairingLink(viewerOrigin: string, api: string, key: string): string {
  const payload = btoa(JSON.stringify({ api, key })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  return `${viewerOrigin.replace(/\/+$/, '')}/m/#pair=${payload}`
}
