import { ref } from 'vue'

type ToastKind = 'success' | 'error' | 'info'

export type ToastItem = {
  id: number
  kind: ToastKind
  text: string
}

const toasts = ref<ToastItem[]>([])
let seq = 1

// Errors stay up long enough to be read; confirmations get out of the way.
const DEFAULT_MS: Record<ToastKind, number> = { success: 3200, info: 3600, error: 7000 }
const MAX_VISIBLE = 4

export function useToast() {
  function removeToast(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  function pushToast(text: string, kind: ToastKind = 'info', timeoutMs = DEFAULT_MS[kind]) {
    // The same message twice in a row (a failing poll, a double click) is one toast.
    const last = toasts.value[toasts.value.length - 1]
    if (last && last.text === text && last.kind === kind) return
    const id = seq++
    toasts.value = [...toasts.value, { id, kind, text }].slice(-MAX_VISIBLE)
    setTimeout(() => removeToast(id), timeoutMs)
  }

  return { toasts, pushToast, removeToast }
}
