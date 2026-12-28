<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import type { AlbumBatchChange, AlbumConfigPatch, AlbumSendMode } from '../types/admin'
import { displayLabel, parseAttributes } from '../utils/displays'
import { sendModeHelp, sendModes } from '../utils/sendModes'
import DisplayPicker from './DisplayPicker.vue'
import ModalDialog from './ModalDialog.vue'
import SegmentedControl from './SegmentedControl.vue'
import TagInput from './TagInput.vue'

/**
 * Edit many albums at once. Every field starts at "Keep", so the change sent is
 * exactly the fields someone touched; each album keeps everything else.
 */
const props = defineProps<{
  open: boolean
  /** The selected albums, for the title and the list of names. */
  albums: { id: number; name: string }[]
  busy?: boolean
  /** Tags offered while typing: the ones the library uses. */
  tagSuggestions?: string[]
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'apply', change: AlbumBatchChange): void
}>()

type Flag = 'keep' | 'on' | 'off'
type Inheritable = 'keep' | 'on' | 'off' | 'inherit'
type Text = 'keep' | 'set' | 'clear'

const sendMode = ref<AlbumSendMode | ''>('')
const nsfw = ref<Flag>('keep')
const batchSize = ref<Text>('keep')
const batchSizeValue = ref(5)
const caption = ref<Text>('keep')
const captionValue = ref('')
const title = ref<Text>('keep')
const titleValue = ref('')
const embed = ref<Inheritable>('keep')
const ordered = ref<Flag>('keep')
const cover = ref<Inheritable>('keep')
const display = ref<'keep' | 'set'>('keep')
const displayValue = ref('')
const displayValid = ref(true)
const attributes = ref<'keep' | 'merge'>('keep')
const attributesValue = ref('')
const addTags = ref<string[]>([])
const removeTags = ref<string[]>([])

function reset() {
  sendMode.value = ''
  nsfw.value = 'keep'
  batchSize.value = 'keep'
  batchSizeValue.value = 5
  caption.value = 'keep'
  captionValue.value = ''
  title.value = 'keep'
  titleValue.value = ''
  embed.value = 'keep'
  ordered.value = 'keep'
  cover.value = 'keep'
  display.value = 'keep'
  displayValue.value = ''
  attributes.value = 'keep'
  attributesValue.value = ''
  addTags.value = []
  removeTags.value = []
}

// Every opening starts from "change nothing".
watch(
  () => props.open,
  (open) => {
    if (open) reset()
  },
)

const flagOptions = [
  { value: 'keep' as const, label: 'Keep' },
  { value: 'on' as const, label: 'On' },
  { value: 'off' as const, label: 'Off' },
]
const textOptions = [
  { value: 'keep' as const, label: 'Keep' },
  { value: 'set' as const, label: 'Set' },
  { value: 'clear' as const, label: 'Clear' },
]
const embedOptions = [
  { value: 'keep' as const, label: 'Keep' },
  { value: 'on' as const, label: 'Embed' },
  { value: 'off' as const, label: 'Plain text' },
  { value: 'inherit' as const, label: 'Rule default', title: 'Follow the delivery rule and app defaults' },
]
const coverOptions = [
  { value: 'keep' as const, label: 'Keep' },
  { value: 'on' as const, label: 'Include' },
  { value: 'off' as const, label: 'Leave out' },
  { value: 'inherit' as const, label: 'Default' },
]
const setOptions = [
  { value: 'keep' as const, label: 'Keep' },
  { value: 'set' as const, label: 'Set' },
]
const mergeOptions = [
  { value: 'keep' as const, label: 'Keep' },
  { value: 'merge' as const, label: 'Merge' },
]
const orderOptions = [
  { value: 'keep' as const, label: 'Keep' },
  { value: 'on' as const, label: 'Filename order' },
  { value: 'off' as const, label: 'Random' },
]

const parsedAttributes = computed(() => (attributes.value === 'merge' ? parseAttributes(attributesValue.value) : null))
const attributesError = computed(() => (parsedAttributes.value && 'error' in parsedAttributes.value ? parsedAttributes.value.error : ''))

const batchSizeValid = computed(
  () => batchSize.value !== 'set' || (Number.isInteger(batchSizeValue.value) && batchSizeValue.value >= 1 && batchSizeValue.value <= 10),
)

const change = computed<AlbumBatchChange>(() => {
  const config: AlbumConfigPatch = {}
  if (nsfw.value !== 'keep') config.nsfw = nsfw.value === 'on'
  if (batchSize.value === 'set') config.batch_size = batchSizeValue.value
  if (batchSize.value === 'clear') config.batch_size = 0
  if (caption.value === 'set') config.caption = captionValue.value.trim()
  if (caption.value === 'clear') config.caption = ''
  if (title.value === 'set') config.title = titleValue.value.trim()
  if (title.value === 'clear') config.title = ''
  if (embed.value !== 'keep') config.use_embed = embed.value === 'inherit' ? null : embed.value === 'on'
  if (ordered.value !== 'keep') config.ordered = ordered.value === 'on'
  if (cover.value !== 'keep') config.include_cover = cover.value === 'inherit' ? null : cover.value === 'on'

  const out: AlbumBatchChange = {}
  if (sendMode.value) out.send_mode = sendMode.value
  if (Object.keys(config).length) out.config = config
  if (display.value === 'set') out.display = displayValue.value
  const attrs = parsedAttributes.value
  if (attrs && 'value' in attrs && Object.keys(attrs.value).length) out.attributes = attrs.value
  if (addTags.value.length) out.add_tags = [...addTags.value]
  if (removeTags.value.length) out.remove_tags = [...removeTags.value]
  return out
})

/** The change in words, so "Apply" says what it will do. */
const summary = computed(() => {
  const c = change.value
  const cfg = c.config ?? {}
  const parts: string[] = []
  if (c.send_mode) parts.push(`send mode → ${c.send_mode}`)
  if (cfg.nsfw !== undefined) parts.push(`spoiler ${cfg.nsfw ? 'on' : 'off'}`)
  if (cfg.batch_size !== undefined) parts.push(cfg.batch_size ? `batch size → ${cfg.batch_size}` : 'batch size → mode default')
  if (cfg.caption !== undefined) parts.push(cfg.caption ? 'caption set' : 'caption cleared')
  if (cfg.title !== undefined) parts.push(cfg.title ? 'title set' : 'title cleared')
  if (cfg.use_embed !== undefined) parts.push(cfg.use_embed === null ? 'embed → rule default' : cfg.use_embed ? 'embed on' : 'plain text')
  if (cfg.ordered !== undefined) parts.push(cfg.ordered ? 'filename order' : 'random order')
  if (cfg.include_cover !== undefined) parts.push(cfg.include_cover === null ? 'cover → default' : cfg.include_cover ? 'cover included' : 'cover left out')
  if (c.display !== undefined) parts.push(`viewer display → ${displayLabel(c.display)}`)
  if (c.attributes) parts.push(`attributes: ${Object.keys(c.attributes).join(', ')}`)
  if (c.add_tags) parts.push(`add tags ${c.add_tags.join(', ')}`)
  if (c.remove_tags) parts.push(`remove tags ${c.remove_tags.join(', ')}`)
  return parts
})

const canApply = computed(
  () => summary.value.length > 0 && batchSizeValid.value && (display.value !== 'set' || displayValid.value) && !attributesError.value && !props.busy,
)

const target = computed(() => {
  const n = props.albums.length
  return n === 1 ? 'this album' : n === 2 ? 'both albums' : `all ${n} albums`
})

const heading = computed(() => (props.albums.length === 1 ? 'Edit 1 album' : `Edit ${props.albums.length} albums`))
const shownNames = computed(() => props.albums.slice(0, 6).map((a) => a.name))

function apply() {
  if (canApply.value) emit('apply', change.value)
}
</script>

<template>
  <ModalDialog :open="open" :title="heading" wide :persistent="busy" @close="emit('close')">
    <p class="modalText batchNames">
      {{ shownNames.join(', ') }}<template v-if="albums.length > shownNames.length"> and {{ albums.length - shownNames.length }} more</template>
    </p>
    <p class="small muted batchIntro">Only what you change here is applied. Every other setting each album has stays as it is.</p>

    <div class="batchGrid">
      <label class="batchLabel" for="batch-send-mode">Send mode</label>
      <div class="batchControl">
        <select id="batch-send-mode" v-model="sendMode" class="selectCompact">
          <option value="">Keep each album’s own</option>
          <option v-for="m in sendModes()" :key="m" :value="m">{{ m }} — {{ sendModeHelp(m) }}</option>
        </select>
      </div>

      <span class="batchLabel">Spoiler (NSFW)</span>
      <div class="batchControl">
        <SegmentedControl v-model="nsfw" :options="flagOptions" label="Spoiler" />
        <span class="fieldHint">Posts the files blurred until clicked, and keeps the album off the viewer’s safe room.</span>
      </div>

      <span class="batchLabel">Batch size</span>
      <div class="batchControl">
        <div class="batchInline">
          <SegmentedControl v-model="batchSize" :options="textOptions" label="Batch size" />
          <input
            v-if="batchSize === 'set'"
            v-model.number="batchSizeValue"
            type="number"
            min="1"
            max="10"
            class="batchNumber"
            aria-label="Files per message"
            :aria-invalid="batchSizeValid ? undefined : 'true'"
          />
        </div>
        <span v-if="!batchSizeValid" class="fieldError">1 to 10 — Discord takes at most 10 files a message.</span>
        <span v-else class="fieldHint">Files per message in Random, Order and Custom. Clear returns to the mode’s default.</span>
      </div>

      <span class="batchLabel">Caption</span>
      <div class="batchControl">
        <SegmentedControl v-model="caption" :options="textOptions" label="Caption" />
        <textarea v-if="caption === 'set'" v-model="captionValue" rows="2" aria-label="Caption" placeholder="{album} · {shown} of {album_total}"></textarea>
        <span class="fieldHint">The message body. It overrides the delivery rule’s caption; placeholders work as in the rule editor.</span>
      </div>

      <span class="batchLabel">Add tags</span>
      <div class="batchControl">
        <TagInput v-model="addTags" :suggestions="tagSuggestions" label="Tags to add" />
      </div>

      <span class="batchLabel">Remove tags</span>
      <div class="batchControl">
        <TagInput v-model="removeTags" :suggestions="tagSuggestions" label="Tags to remove" />
        <span class="fieldHint">Each album’s own tags only. Tags a sync gives an album come from its folder and come back with the next sync.</span>
      </div>
    </div>

    <details class="batchMore">
      <summary>More settings</summary>
      <div class="batchGrid">
        <span class="batchLabel">Title</span>
        <div class="batchControl">
          <SegmentedControl v-model="title" :options="textOptions" label="Title" />
          <input v-if="title === 'set'" v-model="titleValue" aria-label="Title" />
        </div>

        <span class="batchLabel">Format</span>
        <div class="batchControl">
          <SegmentedControl v-model="embed" :options="embedOptions" label="Message format" />
        </div>

        <span class="batchLabel">Order</span>
        <div class="batchControl">
          <SegmentedControl v-model="ordered" :options="orderOptions" label="Order" />
          <span class="fieldHint">Custom mode only.</span>
        </div>

        <span class="batchLabel">Cover</span>
        <div class="batchControl">
          <SegmentedControl v-model="cover" :options="coverOptions" label="Cover" />
          <span class="fieldHint">Custom mode only. Default includes it.</span>
        </div>

        <span class="batchLabel">Viewer display</span>
        <div class="batchControl">
          <SegmentedControl v-model="display" :options="setOptions" label="Viewer display" />
          <DisplayPicker v-if="display === 'set'" v-model="displayValue" v-model:valid="displayValid" />
          <span v-else class="fieldHint">How sendmemes-web shows the albums.</span>
        </div>

        <span class="batchLabel">Attributes</span>
        <div class="batchControl">
          <SegmentedControl v-model="attributes" :options="mergeOptions" label="Attributes" />
          <textarea
            v-if="attributes === 'merge'"
            v-model="attributesValue"
            rows="3"
            class="attributesInput"
            aria-label="Attributes to merge"
            placeholder='{"my-plugin": {"key": "value"}}'
          ></textarea>
          <span v-if="attributesError" class="fieldError">{{ attributesError }}</span>
          <span v-else class="fieldHint">Merged one top-level key at a time; a key set to null is removed. Other keys stay.</span>
        </div>
      </div>
    </details>

    <p class="batchSummary" aria-live="polite">
      <template v-if="summary.length">For {{ target }}: <strong>{{ summary.join(', ') }}</strong>.</template>
      <template v-else>Nothing changed yet.</template>
    </p>

    <template #actions>
      <button type="button" :disabled="busy" @click="emit('close')">Cancel</button>
      <button type="button" class="btnPrimary" :disabled="!canApply" @click="apply">
        {{ busy ? 'Saving…' : `Apply to ${albums.length}` }}
      </button>
    </template>
  </ModalDialog>
</template>

<style scoped>
.batchNames {
  margin-bottom: var(--sp-2);
}

.batchIntro {
  margin: 0 0 var(--sp-6);
}

.batchGrid {
  display: grid;
  grid-template-columns: minmax(7rem, max-content) minmax(0, 1fr);
  gap: var(--sp-5) var(--sp-6);
  align-items: start;
}

.batchLabel {
  padding-top: var(--sp-2);
  color: var(--text-label);
  font-size: var(--fs-md);
}

.batchControl {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--sp-2);
  min-width: 0;
}

.batchControl > select,
.batchControl > input,
.batchControl > textarea {
  width: 100%;
}

.batchInline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--sp-3);
}

.batchNumber {
  width: 5rem;
}

.attributesInput {
  font-family: monospace;
  font-size: var(--fs-sm);
}

.batchMore {
  margin-top: var(--sp-6);
}

.batchMore summary {
  cursor: pointer;
  color: var(--link);
  font-size: var(--fs-md);
  margin-bottom: var(--sp-5);
}

.batchSummary {
  margin: var(--sp-6) 0 0;
  color: var(--text-soft);
  font-size: var(--fs-md);
  overflow-wrap: anywhere;
}

@media (max-width: 560px) {
  .batchGrid {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--sp-2);
  }

  .batchLabel {
    padding-top: var(--sp-4);
  }
}
</style>
