import { ref, watch } from 'vue'

import { api } from '../api'
import type { AlbumSort } from '../api/types'

/*
 * Per-device state. Favorites live on the phone, not the server, for the
 * prototype: there is one user, and a server-side list would need accounts
 * to mean anything. The one thing that does reach the server is the first
 * heart on an album, which bumps the same rating a Discord reaction does.
 */

function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

function persist<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage unavailable: keep working in memory.
  }
}

function stored<T>(key: string, fallback: T) {
  const r = ref(load(key, fallback))
  watch(r, (v) => persist(key, v), { deep: true })
  return r
}

const favorites = stored<number[]>('sendmemes_viewer_favs', [])
const liked = stored<number[]>('sendmemes_viewer_liked', [])

export const prefs = {
  sort: stored<AlbumSort>('sendmemes_viewer_sort', 'recent'),
  gridColumns: stored<2 | 3 | 4>('sendmemes_viewer_cols', 3),
  /** Feed shows thumbnails until a slide is close, then the original. Off = always original. */
  feedDataSaver: stored<boolean>('sendmemes_viewer_saver', true),
  feedMuted: stored<boolean>('sendmemes_viewer_muted', true),
}

export function useFavorites() {
  const isFavorite = (id: number) => favorites.value.includes(id)

  async function toggle(id: number): Promise<boolean> {
    if (isFavorite(id)) {
      favorites.value = favorites.value.filter((x) => x !== id)
      return false
    }
    favorites.value = [id, ...favorites.value]
    if (!liked.value.includes(id)) {
      liked.value = [...liked.value, id]
      api.like(id).catch(() => {
        // A lost like is not worth an error toast; let a later heart retry it.
        liked.value = liked.value.filter((x) => x !== id)
      })
    }
    return true
  }

  return { favorites, isFavorite, toggle }
}
