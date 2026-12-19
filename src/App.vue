<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'

import ConfirmDialog from './components/ConfirmDialog.vue'
import RelTime from './components/RelTime.vue'
import ToastStack from './components/ToastStack.vue'
import { useConnection } from './composables/useConnection'
import { loadExtPages, useExtPages } from './composables/useExtPages'
import { loadMeta } from './composables/useMeta'
import { loadOptions } from './composables/useOptions'
import { useJobs } from './composables/useJobs'
import { useToast } from './composables/useToast'
import { type NavEntry, withExtPages } from './router/nav'

const route = useRoute()
const { normalizedBase, isAuthenticated } = useConnection()

// The bot describes its send modes, triggers and placeholders once per
// connection; every menu reads them from there. Its runtime options too, for
// the album editor.
watch(
  [normalizedBase, isAuthenticated],
  ([, authed]) => {
    if (!authed) return
    void loadMeta(true)
    void loadOptions(true)
    void loadExtPages(true)
  },
  { immediate: true },
)
const { pushToast } = useToast()
const { jobs, running, hasRunning, start: startJobs } = useJobs()

const isLogin = computed(() => route.path === '/login')

// ------------------------------------------------------------------ nav --

const { pages: extPages } = useExtPages()
const nav = computed(() => withExtPages(extPages.value))

function isActive(entry: NavEntry): boolean {
  const paths = entry.children?.map((c) => c.to) ?? [entry.to]
  return paths.some((p) => (p === '/' ? route.path === '/' : route.path === p || route.path.startsWith(`${p}/`)))
}

/** The group the current page belongs to, whose siblings the sub-nav lists. */
const activeGroup = computed(() => nav.value.find((e) => e.children && isActive(e)))

watch(
  () => route.meta.title,
  (t) => {
    document.title = t ? `${t} · SendMemes` : 'SendMemes Console'
  },
  { immediate: true },
)

// ---------------------------------------------------------------- theme --

type ThemeMode = 'dark' | 'light'

function initialTheme(): ThemeMode {
  const stored = localStorage.getItem('sendmemes_ui_theme')
  if (stored === 'dark' || stored === 'light') return stored
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
}

const theme = ref<ThemeMode>(initialTheme())
document.documentElement.setAttribute('data-theme', theme.value)

watch(theme, (v) => {
  localStorage.setItem('sendmemes_ui_theme', v)
  document.documentElement.setAttribute('data-theme', v)
})

function toggleTheme() {
  theme.value = theme.value === 'dark' ? 'light' : 'dark'
}

// --------------------------------------------------------------- health --

// Re-checked every minute while the console is open, so a bot that goes down
// shows up in the header without anyone pressing a button. A toast only on
// the transition, not on every failed probe.
type Health = 'checking' | 'ok' | 'fail'
const health = ref<Health>('checking')
const healthCheckedAt = ref<string | null>(null)
let healthTimer: ReturnType<typeof setInterval> | null = null
const HEALTH_MS = 60_000

async function checkHealth(announce = false) {
  const before = health.value
  health.value = before === 'ok' || before === 'fail' ? before : 'checking'
  let ok = false
  try {
    const res = await fetch(`${normalizedBase.value}/healthz`)
    ok = res.ok
  } catch {
    ok = false
  }
  health.value = ok ? 'ok' : 'fail'
  healthCheckedAt.value = new Date().toISOString()
  if (!ok && (before !== 'fail' || announce)) pushToast(`Cannot reach the bot at ${normalizedBase.value}`, 'error')
  if (ok && before === 'fail') pushToast('The bot is reachable again', 'success')
  if (ok && announce) pushToast('The bot is reachable', 'success')
}

const healthLabel = computed(() => ({ checking: 'Checking…', ok: 'Online', fail: 'Offline' })[health.value])

function startShell() {
  void checkHealth()
  startJobs()
  if (healthTimer === null) healthTimer = setInterval(() => void checkHealth(), HEALTH_MS)
}

onMounted(() => {
  if (!isLogin.value) startShell()
})

watch(isLogin, (login) => {
  if (!login) startShell()
})

onBeforeUnmount(() => {
  if (healthTimer !== null) clearInterval(healthTimer)
})

// ----------------------------------------------------------------- jobs --

const jobsPanelOpen = ref(false)
const jobsWrap = ref<HTMLElement | null>(null)

function kindLabel(kind: string): string {
  if (kind === 'send_test') return 'Send test'
  if (kind === 'schedule_send') return 'Scheduled send'
  if (kind === 'sync') return 'Sync'
  return 'Job'
}

function onDocPointer(e: Event) {
  if (jobsPanelOpen.value && jobsWrap.value && !jobsWrap.value.contains(e.target as Node)) jobsPanelOpen.value = false
}

onMounted(() => document.addEventListener('pointerdown', onDocPointer))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onDocPointer))
</script>

<template>
  <div v-if="isLogin" class="app appLogin">
    <main class="loginShell">
      <RouterView />
    </main>
  </div>
  <template v-else>
    <a class="skipLink" href="#main">Skip to content</a>
    <header class="topbar">
      <div class="topbarInner">
        <RouterLink to="/" class="brand" aria-label="SendMemes console, overview">
          <span class="brandMark" aria-hidden="true">
            <svg viewBox="0 0 20 20"><path d="M3 4.5A2.5 2.5 0 015.5 2h9A2.5 2.5 0 0117 4.5v7a2.5 2.5 0 01-2.5 2.5H9l-4 3.5V14h0a2 2 0 01-2-2zM6.5 6.5a1.2 1.2 0 102.4 0 1.2 1.2 0 00-2.4 0zm4.6 0a1.2 1.2 0 102.4 0 1.2 1.2 0 00-2.4 0zM6.6 9.6c.9 1.4 2 2 3.4 2s2.5-.6 3.4-2z" /></svg>
          </span>
          <span>SendMemes</span>
          <span class="brandSub">console</span>
        </RouterLink>

        <nav class="mainNav" aria-label="Main">
          <template v-for="entry in nav" :key="entry.to">
            <div v-if="entry.children" class="navGroup">
              <RouterLink :to="entry.to" class="navItem" :class="{ active: isActive(entry) }" :aria-current="isActive(entry) ? 'page' : undefined">
                <svg class="navIcon" viewBox="0 0 20 20" aria-hidden="true" v-html="entry.icon"></svg>
                <span>{{ entry.label }}</span>
                <svg class="navCaret" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 4l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
              </RouterLink>
              <div class="navMenu">
                <RouterLink v-for="c in entry.children" :key="c.to" :to="c.to" class="navMenuItem" :class="{ current: route.path === c.to }">
                  {{ c.label }}
                </RouterLink>
              </div>
            </div>
            <RouterLink v-else :to="entry.to" class="navItem" :class="{ active: isActive(entry) }" :aria-current="isActive(entry) ? 'page' : undefined">
              <svg class="navIcon" viewBox="0 0 20 20" aria-hidden="true" v-html="entry.icon"></svg>
              <span>{{ entry.label }}</span>
            </RouterLink>
          </template>
        </nav>

        <div class="topbarActions">
          <div v-if="jobs.length" ref="jobsWrap" class="jobsWrap">
            <button
              type="button"
              class="btnCompact btnGhost"
              :aria-expanded="jobsPanelOpen"
              aria-controls="jobsPanel"
              @click="jobsPanelOpen = !jobsPanelOpen"
            >
              <span v-if="hasRunning" class="btnSpinner" aria-hidden="true"></span>
              {{ hasRunning ? `Running ${running.length}` : 'Jobs' }}
            </button>
            <div v-if="jobsPanelOpen" id="jobsPanel" class="jobsPanel">
              <p class="jobsPanelTitle">Background jobs</p>
              <ul class="jobsList">
                <li v-for="j in jobs.slice(0, 8)" :key="j.id" class="jobsItem">
                  <span class="dot" :class="`dot-${j.status}`" aria-hidden="true"></span>
                  <span class="jobsItemLabel" :title="j.error || undefined">{{ kindLabel(j.kind) }} — {{ j.label || '—' }}</span>
                  <span class="jobsItemStatus">{{ j.status }}</span>
                  <RelTime class="jobsItemTime" :value="j.finished_at || j.started_at" />
                </li>
              </ul>
            </div>
          </div>
          <button
            type="button"
            class="btnCompact btnGhost statusChip"
            :aria-label="`API ${healthLabel}`"
            :title="healthCheckedAt ? `API ${normalizedBase} — last checked ${new Date(healthCheckedAt).toLocaleTimeString()}. Click to check again.` : 'Checking the API…'"
            @click="checkHealth(true)"
          >
            <span class="dot" :class="`dot-${health}`" aria-hidden="true"></span>
            <span>{{ healthLabel }}</span>
          </button>
          <button
            type="button"
            class="btnCompact btnIcon btnGhost"
            :aria-label="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
            :title="theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'"
            @click="toggleTheme"
          >
            <svg v-if="theme === 'dark'" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3.6" fill="none" stroke="currentColor" stroke-width="1.6" /><path d="M10 1.8v2.1M10 16.1v2.1M18.2 10h-2.1M3.9 10H1.8M15.8 4.2l-1.5 1.5M5.7 14.3l-1.5 1.5M15.8 15.8l-1.5-1.5M5.7 5.7L4.2 4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg>
            <svg v-else viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 12.6A7 7 0 017.4 3.5a7 7 0 109.1 9.1z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" /></svg>
          </button>
        </div>
      </div>
    </header>

    <main id="main" class="app" tabindex="-1">
      <nav v-if="activeGroup" class="subnav" :aria-label="`${activeGroup.label} sections`">
        <RouterLink
          v-for="c in activeGroup.children"
          :key="c.to"
          :to="c.to"
          class="subnavItem"
          :class="{ current: route.path === c.to }"
          :aria-current="route.path === c.to ? 'page' : undefined"
        >
          {{ c.label }}
        </RouterLink>
      </nav>
      <RouterView />
    </main>
  </template>
  <ToastStack />
  <ConfirmDialog />
</template>

<style scoped>
.skipLink {
  position: absolute;
  left: var(--sp-4);
  top: calc(-1 * var(--sp-9));
  z-index: 60;
  padding: var(--sp-3) var(--sp-5);
  border-radius: var(--radius-sm);
  background: var(--surface-solid);
  color: var(--text-strong);
}

.skipLink:focus-visible {
  top: var(--sp-3);
}

main:focus {
  outline: none;
}

.statusChip {
  gap: var(--sp-2);
  white-space: nowrap;
}

.jobsWrap {
  position: relative;
}

.jobsPanel {
  position: absolute;
  right: 0;
  top: calc(100% + var(--sp-2));
  z-index: 50;
  width: 22rem;
  max-width: calc(100vw - 2 * var(--sp-5));
  padding: var(--sp-5);
  background: var(--surface-solid);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-float);
}

.jobsPanelTitle {
  margin: 0 0 var(--sp-3);
  font-weight: 600;
  font-size: var(--fs-md);
}

.jobsList {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  max-height: 16rem;
  overflow-y: auto;
}

.jobsItem {
  display: flex;
  align-items: center;
  gap: var(--sp-3);
  font-size: var(--fs-sm);
}

.jobsItemLabel {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.jobsItemStatus {
  color: var(--text-muted);
  text-transform: capitalize;
}

.jobsItemTime {
  color: var(--text-faint);
  font-size: var(--fs-xs);
}

@media (max-width: 720px) {
  .statusChip span:last-child {
    display: none;
  }
}
</style>
