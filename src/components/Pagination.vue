<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { usePreviewSize } from '../composables/usePreviewSize'
import { formatInt } from '../utils/format'

const props = defineProps<{
  total: number
  offset: number
  limit: number
  busy?: boolean
  pageSizeOptions?: number[]
  /** Show the thumbnail-size picker (pages that have a preview column). */
  previewPicker?: boolean
  /** Hide the page-size and preview pickers (for the copy under a table). */
  navOnly?: boolean
}>()

const { previewSize } = usePreviewSize()

const emit = defineEmits<{
  (e: 'update:offset', value: number): void
  (e: 'update:limit', value: number): void
}>()

const sizeOptions = computed(() => props.pageSizeOptions ?? [10, 20, 50, 100])

const currentPage = computed(() => Math.floor(props.offset / Math.max(1, props.limit)) + 1)
const totalPages = computed(() => Math.max(1, Math.ceil(props.total / Math.max(1, props.limit))))

// The page box doubles as "go to page": type a number, press Enter or leave it.
const pageInput = ref(String(currentPage.value))
watch(currentPage, (p) => (pageInput.value = String(p)))

function goTo(page: number) {
  const clamped = Math.min(Math.max(1, page), totalPages.value)
  if (clamped !== currentPage.value) emit('update:offset', (clamped - 1) * props.limit)
  pageInput.value = String(clamped)
}

function submitPage() {
  const n = parseInt(pageInput.value, 10)
  if (Number.isFinite(n)) goTo(n)
  else pageInput.value = String(currentPage.value)
}

function changeLimit(e: Event) {
  const next = Number((e.target as HTMLSelectElement).value) || props.limit
  emit('update:limit', next)
  emit('update:offset', 0)
}

const rangeStart = computed(() => (props.total === 0 ? 0 : props.offset + 1))
const rangeEnd = computed(() => Math.min(props.total, props.offset + props.limit))
</script>

<template>
  <nav class="pagination" aria-label="Pagination">
    <div class="paginationNav">
      <button type="button" class="btnCompact btnIcon" aria-label="First page" :disabled="busy || currentPage <= 1" @click="goTo(1)">«</button>
      <button type="button" class="btnCompact btnIcon" aria-label="Previous page" :disabled="busy || currentPage <= 1" @click="goTo(currentPage - 1)">‹</button>
      <label class="paginationJump">
        <span class="paginationJumpLabel">Page</span>
        <input
          v-model="pageInput"
          class="inputCompact"
          inputmode="numeric"
          :disabled="busy || totalPages <= 1"
          aria-label="Page number"
          @keydown.enter.prevent="submitPage"
          @blur="submitPage"
        />
        <span class="paginationJumpLabel">of {{ formatInt(totalPages) }}</span>
      </label>
      <button type="button" class="btnCompact btnIcon" aria-label="Next page" :disabled="busy || currentPage >= totalPages" @click="goTo(currentPage + 1)">›</button>
      <button type="button" class="btnCompact btnIcon" aria-label="Last page" :disabled="busy || currentPage >= totalPages" @click="goTo(totalPages)">»</button>
      <span class="pageInfo">{{ formatInt(rangeStart) }}–{{ formatInt(rangeEnd) }} of {{ formatInt(total) }}</span>
    </div>
    <div v-if="!navOnly" class="paginationSettings">
      <select class="selectCompact" :value="limit" :disabled="busy" aria-label="Rows per page" @change="changeLimit">
        <option v-for="n in sizeOptions" :key="n" :value="n">{{ n }} / page</option>
      </select>
      <select v-if="previewPicker" v-model="previewSize" class="selectCompact" :disabled="busy" aria-label="Preview thumbnail size">
        <option value="off">Preview: off</option>
        <option value="small">Preview: small</option>
        <option value="medium">Preview: medium</option>
        <option value="large">Preview: large</option>
      </select>
    </div>
  </nav>
</template>
