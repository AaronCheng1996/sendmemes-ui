import { ref } from 'vue'

export type ConfirmOptions = {
  title: string
  message?: string
  /** Label of the confirming button. */
  confirmLabel?: string
  cancelLabel?: string
  /** Paint the confirming button red: the action deletes or discards. */
  danger?: boolean
}

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void }

// One dialog for the whole app, rendered by <ConfirmDialog> in App.vue. A
// module-level ref rather than provide/inject so plain functions can ask too.
const pending = ref<Pending | null>(null)

/**
 * Ask before doing something that cannot be undone. Replaces window.confirm,
 * which cannot be styled, blocks the tab and reads badly on a phone.
 */
export function useConfirm() {
  function confirm(opts: ConfirmOptions): Promise<boolean> {
    // A second request while one is open answers the first with "no".
    pending.value?.resolve(false)
    return new Promise((resolve) => {
      pending.value = { ...opts, resolve }
    })
  }

  function settle(ok: boolean) {
    const p = pending.value
    pending.value = null
    p?.resolve(ok)
  }

  return { pending, confirm, settle }
}
