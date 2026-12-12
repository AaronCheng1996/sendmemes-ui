<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import {
  IMAGE_TEXT_MAX_ATTEMPTS,
  IMAGE_TEXT_MAX_BYTES,
  correctImageText,
  errorMessage,
  getImageText,
  isUnsupported,
} from '../services/adminApi'
import type { Image, ImageText } from '../types/admin'
import { formatInt } from '../utils/format'
import RelTime from './RelTime.vue'
import StateBlock from './StateBlock.vue'

/**
 * The text the OCR reader found in one picture, beside the picture itself, with
 * a box to correct it. Lives in an Images row's expanded detail and loads on
 * mount, so a row nobody opens costs nothing. Pictures only: videos are not read.
 */
const props = defineProps<{ image: Image }>()

const state = ref<'loading' | 'ready' | 'error' | 'unsupported'>('loading')
const loadError = ref('')
/** null once loaded means the reader has not got to this picture yet. */
const record = ref<ImageText | null>(null)
const draft = ref('')
const saving = ref(false)
const saveError = ref('')
const savedAt = ref<string | null>(null)
const previewFailed = ref(false)

async function load() {
  state.value = 'loading'
  try {
    record.value = await getImageText(props.image.id)
    draft.value = record.value?.text ?? ''
    state.value = 'ready'
  } catch (e) {
    if (isUnsupported(e)) state.value = 'unsupported'
    else {
      loadError.value = errorMessage(e)
      state.value = 'error'
    }
  }
}

onMounted(load)

const encoder = new TextEncoder()
const draftBytes = computed(() => encoder.encode(draft.value.trim()).length)
const tooLong = computed(() => draftBytes.value > IMAGE_TEXT_MAX_BYTES)
const dirty = computed(() => draft.value.trim() !== (record.value?.text ?? ''))
/** The bot refuses a correction for a file a sync no longer finds. */
const retired = computed(() => Boolean(props.image.deleted_at))

const status = computed(() => {
  const r = record.value
  if (!r) return { label: 'not read yet', tone: 'badgeMuted' }
  if (r.edited) return { label: 'edited by hand', tone: 'badgeAccent' }
  if (r.status === 'failed') {
    return r.attempts >= IMAGE_TEXT_MAX_ATTEMPTS ? { label: 'given up', tone: 'badgeDanger' } : { label: 'failed', tone: 'badgeDanger' }
  }
  return r.text ? { label: 'read', tone: 'badgeOk' } : { label: 'no text found', tone: 'badgeMuted' }
})

const placeholder = computed(() => {
  if (!record.value) return 'Type the words in this picture, or wait for the reader'
  if (record.value.status === 'failed') return 'The reader could not read this picture; type its words here'
  return 'No text: leave empty, or type the words the reader missed'
})

async function save() {
  if (!dirty.value || tooLong.value || saving.value || retired.value) return
  saving.value = true
  saveError.value = ''
  try {
    const out = await correctImageText(props.image.id, draft.value)
    record.value = out
    draft.value = out.text
    savedAt.value = out.updated_at
  } catch (e) {
    saveError.value = errorMessage(e)
  } finally {
    saving.value = false
  }
}

function revert() {
  draft.value = record.value?.text ?? ''
  clearFeedback()
}

/** Typing again after a save, or a failed one, retires what was said about it. */
function clearFeedback() {
  savedAt.value = null
  saveError.value = ''
}
</script>

<template>
  <div class="textDetail">
    <a
      v-if="image.preview_url && !previewFailed"
      class="textPicture"
      :href="image.preview_url"
      target="_blank"
      rel="noopener"
      title="Open the picture in a new tab"
    >
      <img :src="image.preview_url" :alt="image.url" @error="previewFailed = true" />
    </a>
    <div v-else class="textPicture textPictureEmpty">No preview</div>

    <div class="textBody">
      <div class="textHead">
        <h3 class="textTitle">Text in this picture</h3>
        <span v-if="state === 'ready'" class="badge" :class="status.tone">{{ status.label }}</span>
      </div>

      <StateBlock v-if="state === 'loading'" kind="loading" compact message="Loading the text…" />
      <StateBlock v-else-if="state === 'unsupported'" kind="unsupported" compact title="Needs a newer bot">
        This bot version does not read text in pictures (<code>/v1/admin/images/:id/text</code>).
      </StateBlock>
      <StateBlock v-else-if="state === 'error'" kind="error" compact title="Could not load the text" :message="loadError" @retry="load" />

      <form v-else class="textForm" @submit.prevent="save">
        <p class="textMeta">
          <template v-if="!record">The reader has not got to this picture yet. It reads new pictures every few minutes.</template>
          <template v-else-if="record.edited">
            Corrected by hand <RelTime :value="record.updated_at" />. The reader never overwrites it.
          </template>
          <template v-else-if="record.status === 'failed'">
            <span class="mono">{{ record.engine || 'reader' }}</span> ·
            <template v-if="record.attempts >= IMAGE_TEXT_MAX_ATTEMPTS">given up after {{ formatInt(record.attempts) }} attempts</template>
            <template v-else>attempt {{ formatInt(record.attempts) }} of {{ IMAGE_TEXT_MAX_ATTEMPTS }}, tried again on a later pass</template>
            · <RelTime :value="record.updated_at" />
          </template>
          <template v-else>
            Read by <span class="mono">{{ record.engine || 'the reader' }}</span> <RelTime :value="record.updated_at" />
          </template>
        </p>

        <p v-if="record?.status === 'failed' && record.error" class="textError">{{ record.error }}</p>

        <label class="textField">
          <span class="srOnly">Text in picture #{{ image.id }}</span>
          <textarea
            v-model="draft"
            rows="5"
            :placeholder="placeholder"
            :readonly="retired"
            :aria-invalid="tooLong || undefined"
            @input="clearFeedback"
            @keydown.ctrl.enter.prevent="save"
            @keydown.meta.enter.prevent="save"
          ></textarea>
          <span v-if="tooLong" class="fieldError">
            {{ formatInt(draftBytes) }} bytes: the bot keeps at most {{ formatInt(IMAGE_TEXT_MAX_BYTES) }}.
          </span>
          <span v-else-if="retired" class="fieldHint">A sync no longer finds this file, so its text cannot be changed.</span>
          <span v-else-if="!record?.edited" class="fieldHint">
            One line per row of text. Saving marks it as corrected by hand, and the reader leaves it alone from then on.
          </span>
        </label>

        <details v-if="record?.text_hant" class="textHant">
          <summary>Traditional copy, also searched</summary>
          <pre class="detailPre">{{ record.text_hant }}</pre>
          <p class="fieldHint">Saving a correction drops this copy: a search then matches the text as you typed it.</p>
        </details>

        <div class="textActions">
          <button type="submit" class="btnCompact btnPrimary" :disabled="!dirty || tooLong || saving || retired">
            {{ saving ? 'Saving…' : 'Save text' }}
          </button>
          <button v-if="dirty && !saving" type="button" class="btnCompact btnGhost" @click="revert">Revert</button>
          <span class="textFeedback" role="status" aria-live="polite">
            <span v-if="saveError" class="textFeedbackError">Not saved: {{ saveError }}</span>
            <span v-else-if="savedAt" class="textFeedbackOk">Saved.</span>
          </span>
        </div>
      </form>
    </div>
  </div>
</template>

<style scoped>
/* Picture on the left, text on the right; stacked where the row is narrow. */
.textDetail {
  display: grid;
  grid-template-columns: minmax(0, 14rem) minmax(0, 1fr);
  gap: var(--sp-6);
  align-items: start;
  padding: var(--sp-2) 0 var(--sp-3);
  text-align: left;
}

.textPicture {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 6rem;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--thumb-bg);
  overflow: hidden;
}

.textPicture img {
  display: block;
  max-width: 100%;
  max-height: 20rem;
  object-fit: contain;
}

.textPictureEmpty {
  border-style: dashed;
  border-color: var(--border-strong);
  color: var(--text-faint);
  font-size: var(--fs-xs);
}

.textBody {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
  min-width: 0;
}

.textHead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2) var(--sp-3);
}

.textTitle {
  margin: 0;
  font-size: var(--fs-md);
  font-weight: 600;
  color: var(--text-strong);
}

.textForm {
  display: flex;
  flex-direction: column;
  gap: var(--sp-3);
}

.textMeta {
  margin: 0;
  font-size: var(--fs-sm);
  color: var(--text-muted);
  overflow-wrap: anywhere;
}

.textError {
  margin: 0;
  font-size: var(--fs-sm);
  color: var(--danger-text);
  overflow-wrap: anywhere;
}

/* The bare label rule makes every label a column of large text; this one only
   wraps the box and its hint. */
.textField {
  gap: var(--sp-1);
  font-size: var(--fs-sm);
}

.textField textarea {
  width: 100%;
  min-height: 7rem;
  resize: vertical;
}

.textField textarea[readonly] {
  opacity: 0.85;
}

.textHant summary {
  cursor: pointer;
  font-size: var(--fs-sm);
  color: var(--text-label);
}

.textHant .detailPre {
  margin-top: var(--sp-2);
}

.textHant .fieldHint {
  margin: var(--sp-2) 0 0;
}

.textActions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--sp-2) var(--sp-3);
}

.textFeedback {
  font-size: var(--fs-sm);
}

.textFeedbackOk {
  color: var(--created-text);
}

.textFeedbackError {
  color: var(--danger-text);
  overflow-wrap: anywhere;
}

@media (max-width: 640px) {
  .textDetail {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sp-4);
  }

  .textPicture img {
    max-height: 14rem;
  }
}
</style>
