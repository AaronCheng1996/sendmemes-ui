import { onScopeDispose, ref } from 'vue'

// One shared clock for every relative timestamp on screen, so "3 minutes ago"
// keeps counting without each <RelTime> owning a timer.
const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null
let users = 0

const TICK_MS = 30_000

export function useNow() {
  users++
  if (timer === null) {
    now.value = Date.now()
    timer = setInterval(() => (now.value = Date.now()), TICK_MS)
  }
  onScopeDispose(() => {
    users--
    if (users === 0 && timer !== null) {
      clearInterval(timer)
      timer = null
    }
  })
  return now
}
