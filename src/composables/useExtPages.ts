import { ref } from 'vue'

import { isUnsupported, listExtPages } from '../services/adminApi'
import type { ExtPage } from '../types/admin'

const pages = ref<ExtPage[]>([])
const loaded = ref(false)
let loading: Promise<void> | null = null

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

/** The bot's external pages, reactive, and whether they have been asked for. */
export function useExtPages() {
  return { pages, loaded }
}
