export type AlbumSort = 'recent' | 'popular' | 'name' | 'size'

export interface ViewerAlbum {
  id: number
  name: string
  path?: string
  /** The album's send mode. "Order" marks a comic, which opens in the reader. */
  mode: string
  media_count: number
  likes: number
  updated_at?: string
  /** Absolute, self-authorizing thumbnail URL. */
  cover_url?: string
}

export interface ViewerMedia {
  id: number
  kind: 'image' | 'video'
  name: string
  size?: number
  is_cover?: boolean
  /** Absolute, self-authorizing URLs: drop straight into src. */
  thumb_url: string
  url: string
  /** Set in the shuffle feed, where neighbors come from different albums. */
  album_id?: number
  album_name?: string
}

export interface ViewerAlbumDetail extends ViewerAlbum {
  media: ViewerMedia[]
}

export interface Page<T> {
  items: T[]
  total: number
  offset: number
  limit: number
}

export interface AlbumQuery {
  sort?: AlbumSort
  q?: string
  ids?: number[]
  offset?: number
  limit?: number
}

/** Everything the viewer needs from a server. The demo build swaps in a fake. */
export interface ViewerApi {
  listAlbums(query: AlbumQuery): Promise<Page<ViewerAlbum>>
  getAlbum(id: number): Promise<ViewerAlbumDetail>
  randomAlbum(): Promise<number>
  feed(limit: number): Promise<ViewerMedia[]>
  like(id: number): Promise<void>
}

/** A rejected credential. The app answers it by returning to the connect screen. */
export class UnauthorizedError extends Error {
  constructor() {
    super('The viewer key was rejected')
    this.name = 'UnauthorizedError'
  }
}
