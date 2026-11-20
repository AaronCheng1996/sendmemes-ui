import { UnauthorizedError } from './api/types'
import router from './router'
import { disconnect } from './session'

/**
 * Turns an API failure into a message for the screen. A rejected key is not a
 * message: it means the phone has to be set up again, so it goes back to the
 * connect screen instead.
 */
export function describeError(err: unknown): string {
  if (err instanceof UnauthorizedError) {
    disconnect()
    void router.replace({ name: 'connect', query: { reason: 'rejected' } })
    return ''
  }
  return err instanceof Error ? err.message : 'Something went wrong'
}
