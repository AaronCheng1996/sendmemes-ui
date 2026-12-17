import { computed, ref } from 'vue'

import { listJobs } from '../services/adminApi'
import type { Job, JobKind } from '../types/admin'
import { useToast } from './useToast'

// Module-level singleton so every component shares one poller and job list.
const jobs = ref<Job[]>([])
const lastStatus = new Map<string, string>()
let timer: ReturnType<typeof setInterval> | null = null

const POLL_MS = 3000

function kindLabel(kind: JobKind | string): string {
  switch (kind) {
    case 'send_test':
      return 'Send test'
    case 'schedule_send':
      return 'Scheduled send'
    case 'sync':
      return 'Sync'
    case 'catalog_backfill':
      return 'Catalog backfill'
    default:
      return 'Job'
  }
}

/** What a finished job's result adds to its toast; empty for most kinds. */
function resultNote(j: Job): string {
  if (j.kind !== 'catalog_backfill' || !j.result) return ''
  const r = j.result as { pending?: number; posted?: number; failed?: number; stopped?: string }
  let note = `: posted ${r.posted ?? 0} of ${r.pending ?? 0}`
  if (r.failed) note += `, ${r.failed} failed`
  if (r.stopped) note += ` — stopped: ${r.stopped}`
  return note
}

export function useJobs() {
  const { pushToast } = useToast()

  const running = computed(() => jobs.value.filter((j) => j.status === 'running'))
  const hasRunning = computed(() => running.value.length > 0)

  function stop() {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  async function poll() {
    let next: Job[]
    try {
      next = await listJobs()
    } catch {
      return // transient error — keep the current list and try again next tick
    }

    // Toast on running -> terminal transitions we have actually observed.
    for (const j of next) {
      if (lastStatus.get(j.id) === 'running' && j.status !== 'running') {
        const label = j.label || kindLabel(j.kind)
        if (j.status === 'succeeded') {
          pushToast(`${kindLabel(j.kind)} finished — ${label}${resultNote(j)}`, 'success')
        } else {
          pushToast(`${kindLabel(j.kind)} failed — ${label}${j.error ? `: ${j.error}` : ''}`, 'error')
        }
      }
    }

    lastStatus.clear()
    for (const j of next) lastStatus.set(j.id, j.status)
    jobs.value = next

    if (!next.some((j) => j.status === 'running')) {
      stop()
    }
  }

  // start refreshes immediately (so a just-queued job appears) and ensures the
  // 3s poller is running; poll() stops it once nothing is running.
  function start() {
    void poll()
    if (timer === null) {
      timer = setInterval(() => void poll(), POLL_MS)
    }
  }

  return { jobs, running, hasRunning, start, refresh: poll }
}
