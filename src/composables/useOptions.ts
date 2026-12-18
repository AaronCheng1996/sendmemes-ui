import { ref } from 'vue'

import { getOptions, isUnsupported } from '../services/adminApi'
import type { AppOptions } from '../types/admin'

const options = ref<AppOptions>({})
let loading: Promise<void> | null = null

/**
 * Loads the bot's runtime options once per connection, for the pages that
 * only read them (the album editor's renderer list and attributes form).
 * Against a bot too old to have options, they stay empty.
 */
export function loadOptions(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    try {
      options.value = await getOptions()
    } catch (e) {
      if (!isUnsupported(e)) loading = null // try again next time
      options.value = {}
    }
  })()
  return loading
}

/** Puts what a PATCH /options answered in place, so every reader sees it. */
export function setOptions(o: AppOptions) {
  options.value = o
}

/** The bot's runtime options, reactive. */
export function useOptions() {
  return options
}
