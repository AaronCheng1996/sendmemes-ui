import { ref } from 'vue'

import { isUnsupported, listExtAlbumPages, listExtPages } from '../services/adminApi'
import type { ExtPage } from '../types/admin'

const pages = ref<ExtPage[]>([])
const loaded = ref(false)
let loading: Promise<void> | null = null

/** Album id → the names of the pages that view it. */
const albumPages = ref<Record<string, string[]>>({})

/**
 * Loads the bot's external pages once per connection, for the navigation and
 * the page that frames them. Against a bot too old to have any, there are none.
 */
export function loadExtPages(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    try {
      pages.value = (await listExtPages()).pages ?? []
    } catch (e) {
      if (!isUnsupported(e)) loading = null // try again next time
      pages.value = []
    } finally {
      loaded.value = true
    }
  })()
  return loading
}

/**
 * Loads which albums the pages view, afresh each time: a sync may have
 * brought the files that make an album one of theirs. Asked only when some
 * page views albums; a failure leaves the albums without their buttons.
 */
export async function loadAlbumPages(): Promise<void> {
  await loadExtPages()
  if (!pages.value.some((p) => p.albums?.length)) {
    albumPages.value = {}
    return
  }
  try {
    albumPages.value = (await listExtAlbumPages()).albums ?? {}
  } catch {
    albumPages.value = {}
  }
}

/** The pages that view an album, in the bot's order. */
export function pagesForAlbum(albumId: number): ExtPage[] {
  const names = albumPages.value[String(albumId)] ?? []
  return pages.value.filter((p) => names.includes(p.name))
}

/** Where in a page one album is shown, relative to the page. */
export function albumPathIn(page: ExtPage, albumId: number): string {
  return (page.album_path ?? '?album={id}').split('{id}').join(encodeURIComponent(String(albumId)))
}

/** The bot's external pages, reactive, and whether they have been asked for. */
export function useExtPages() {
  return { pages, loaded, albumPages }
}
