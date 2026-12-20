<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

import PageHeader from '../components/PageHeader.vue'
import StateBlock from '../components/StateBlock.vue'
import { useConnection } from '../composables/useConnection'
import { albumPathIn, useExtPages } from '../composables/useExtPages'
import { errorMessage, extPageTicket, isUnsupported, listAlbums } from '../services/adminApi'

/**
 * A page of another service (EXT_PAGES), served through the bot and shown in
 * a frame. The frame cannot send the admin key, so each opening asks the bot
 * for a short ticket, which the bot trades for a cookie of that page's own.
 *
 * With ?album=<id>, a page that views albums opens at that album, as the
 * Albums page's button for it does.
 */
const route = useRoute()
const { normalizedBase } = useConnection()
const { pages, loaded } = useExtPages()

const name = computed(() => String(route.params.name ?? ''))
const page = computed(() => pages.value.find((p) => p.name === name.value))
const title = computed(() => page.value?.title ?? name.value)

const albumId = computed(() => {
  const q = route.query.album
  return typeof q === 'string' && /^[1-9]\d*$/.test(q) ? Number(q) : null
})
/** Where in the page the frame opens: an album's place, or the page's start. */
const where = computed(() => (page.value?.albums?.length && albumId.value !== null ? albumPathIn(page.value, albumId.value) : ''))

// The album's name, for the header; the page opens without it.
const albumName = ref('')
watch(
  albumId,
  async (id) => {
    albumName.value = ''
    if (id === null) return
    try {
      const found = await listAlbums({ limit: 1, filterField: 'id', filterQ: String(id), includeMissing: true })
      if (albumId.value === id) albumName.value = found.items.find((a) => a.id === id)?.name ?? ''
    } catch {
      // The header says "Album #id" instead.
    }
  },
  { immediate: true },
)
const albumLabel = computed(() => (albumId.value === null ? '' : albumName.value || `Album #${albumId.value}`))

type State = 'loading' | 'ready' | 'error' | 'unsupported' | 'missing'
const state = ref<State>('loading')
const error = ref('')
const src = ref('')

async function ticketUrl(): Promise<string> {
  const t = await extPageTicket(name.value, where.value)
  return `${normalizedBase.value}${t.url}`
}

async function open() {
  if (loaded.value && !page.value) {
    state.value = 'missing'
    return
  }
  state.value = 'loading'
  src.value = ''
  try {
    src.value = await ticketUrl()
    state.value = 'ready'
    await nextTick()
    fit()
  } catch (e) {
    error.value = errorMessage(e)
    state.value = isUnsupported(e) ? 'unsupported' : 'error'
  }
}

/** The page in a tab of its own. The tab is opened at once, inside the
 *  click, so no popup blocker takes it for an unasked one. */
async function openTab() {
  const tab = window.open('about:blank', '_blank')
  if (!tab) return
  tab.opener = null
  try {
    tab.location.href = await ticketUrl()
  } catch (e) {
    tab.close()
    error.value = errorMessage(e)
    state.value = 'error'
  }
}

// The frame fills the window below where it starts.
const frameWrap = ref<HTMLElement | null>(null)
const height = ref(0)

function fit() {
  const el = frameWrap.value
  if (!el) return
  const top = el.getBoundingClientRect().top + window.scrollY
  const gap = parseFloat(getComputedStyle(el).marginBottom) || 0
  height.value = Math.max(window.innerHeight - top - gap, window.innerHeight / 2)
}

watch([name, loaded, where], () => void open(), { immediate: true })
watch([title, albumLabel], ([t, a]) => (document.title = `${a ? `${a} · ` : ''}${t} · SendMemes`), { immediate: true })

onMounted(() => window.addEventListener('resize', fit))
onBeforeUnmount(() => window.removeEventListener('resize', fit))
</script>

<template>
  <section class="extPage">
    <PageHeader
      :title="title"
      :description="where ? albumLabel : undefined"
      :back="where ? { to: '/albums', label: 'Albums' } : undefined"
    >
      <template #actions>
        <button type="button" class="btnCompact" :disabled="state === 'loading'" @click="open">Reload</button>
        <button type="button" class="btnCompact" :disabled="state === 'missing' || state === 'unsupported'" @click="openTab">Open in a tab</button>
      </template>
    </PageHeader>

    <StateBlock v-if="state === 'loading'" kind="loading" title="Opening…" />
    <StateBlock v-else-if="state === 'error'" kind="error" title="This page did not open" :message="error" @retry="open" />
    <StateBlock v-else-if="state === 'unsupported'" kind="unsupported" title="This bot has no external pages" :message="error" />
    <StateBlock
      v-else-if="state === 'missing'"
      kind="empty"
      title="No such page"
      message="The bot lists no page by this name. Its pages come from the EXT_PAGES setting."
    />

    <div v-show="state === 'ready'" ref="frameWrap" class="extFrameWrap" :style="{ height: `${height}px` }">
      <iframe v-if="src" :key="src" :src="src" :title="title" class="extFrame" referrerpolicy="no-referrer" allow="fullscreen"></iframe>
    </div>
  </section>
</template>

<style scoped>
.extFrameWrap {
  margin-bottom: var(--sp-6);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  overflow: hidden;
  background: var(--surface-solid);
}

.extFrame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
</style>
