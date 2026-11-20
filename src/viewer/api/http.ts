import { currentKey, normalizedBase } from '../session'
import {
  type AlbumQuery,
  type Page,
  UnauthorizedError,
  type ViewerAlbum,
  type ViewerAlbumDetail,
  type ViewerApi,
  type ViewerMedia,
} from './types'

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${normalizedBase.value}${path}`, {
    ...init,
    headers: { Accept: 'application/json', 'X-Viewer-Key': currentKey(), ...init.headers },
  })
  if (res.status === 401 || res.status === 403) throw new UnauthorizedError()
  if (!res.ok) {
    let msg = `Request failed (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body.error) msg = body.error
    } catch {
      // Not JSON; keep the status line.
    }
    throw new Error(msg)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

/** The server hands out media URLs relative to itself; make them absolute. */
function abs(url: string | undefined): string {
  if (!url) return ''
  return /^https?:/i.test(url) ? url : `${normalizedBase.value}${url}`
}

function album<T extends ViewerAlbum>(a: T): T {
  return { ...a, cover_url: abs(a.cover_url) }
}

function media(m: ViewerMedia): ViewerMedia {
  return { ...m, thumb_url: abs(m.thumb_url), url: abs(m.url) }
}

export const httpApi: ViewerApi = {
  async listAlbums(q: AlbumQuery) {
    const p = new URLSearchParams()
    if (q.sort) p.set('sort', q.sort)
    if (q.q) p.set('q', q.q)
    if (q.ids?.length) p.set('ids', q.ids.join(','))
    p.set('offset', String(q.offset ?? 0))
    p.set('limit', String(q.limit ?? 30))
    const page = await call<Page<ViewerAlbum>>(`/v1/viewer/albums?${p}`)
    return { ...page, items: page.items.map(album) }
  },

  async getAlbum(id: number) {
    const detail = await call<ViewerAlbumDetail>(`/v1/viewer/albums/${id}`)
    return { ...album(detail), media: detail.media.map(media) }
  },

  async randomAlbum() {
    const res = await call<{ id: number }>('/v1/viewer/albums/random')
    return res.id
  },

  async feed(limit: number) {
    const res = await call<{ items: ViewerMedia[] }>(`/v1/viewer/feed?limit=${limit}`)
    return res.items.map(media)
  },

  async like(id: number) {
    await call<void>(`/v1/viewer/albums/${id}/like`, { method: 'POST' })
  },
}

/** Checks a server + key pair before it is saved, so a typo fails on the connect screen. */
export async function probe(base: string, key: string): Promise<void> {
  const root = base.trim().replace(/\/+$/, '')
  let res: Response
  try {
    res = await fetch(`${root}/v1/viewer/albums?limit=1`, { headers: { 'X-Viewer-Key': key.trim() } })
  } catch {
    throw new Error('Cannot reach the server. Check the address.')
  }
  if (res.status === 401) throw new Error('That key was rejected.')
  if (res.status === 403) throw new Error('The viewer is not enabled on this server (VIEWER_API_KEY is unset).')
  if (!res.ok) throw new Error(`The server answered ${res.status}.`)
}
