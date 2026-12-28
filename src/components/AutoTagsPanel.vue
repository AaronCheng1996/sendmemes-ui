<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import { loadOptions, setOptions, useOptions } from '../composables/useOptions'
import { useToast } from '../composables/useToast'
import { errorMessage, patchOptions } from '../services/adminApi'
import type { AutoTagOptions } from '../types/admin'
import ToggleSwitch from './ToggleSwitch.vue'

/**
 * The tags a sync gives albums by itself. They sit beside an album's own tags
 * and are recomputed at every sync, so an album's tags here never need a hand
 * edit. An album.json's "tags" are always applied, whatever is set here.
 */
const { pushToast } = useToast()
const options = useOptions()

type RuleRow = { key: number; tag: string; path: string; file: string }

const MAX_RULES = 100
const MAX_TAG_LEN = 50

const folderNames = ref(false)
const rules = ref<RuleRow[]>([])
const busy = ref(false)
let nextKey = 1

function reset() {
  const o = options.value.auto_tags
  folderNames.value = !!o?.folder_names
  rules.value = (o?.rules ?? []).map((r) => ({ key: nextKey++, tag: r.tag, path: r.path ?? '', file: r.file ?? '' }))
}

onMounted(async () => {
  await loadOptions(true)
  reset()
})

function addRule() {
  rules.value = [...rules.value, { key: nextKey++, tag: '', path: '', file: '' }]
}

function removeRule(key: number) {
  rules.value = rules.value.filter((r) => r.key !== key)
}

/** What is wrong with a rule, or '' when nothing is. */
function ruleError(r: RuleRow): string {
  const tag = r.tag.trim()
  if (!tag) return 'Give the rule a tag.'
  if (tag.includes(',')) return 'A tag cannot hold a comma.'
  if ([...tag].length > MAX_TAG_LEN) return `A tag is at most ${MAX_TAG_LEN} characters.`
  if (!r.path.trim() && !r.file.trim()) return 'Give a folder, a file pattern or both.'
  if (r.file.includes('/')) return 'A file pattern matches a file name only, not a path.'
  return ''
}

const formError = computed(() => {
  if (rules.value.length > MAX_RULES) return `At most ${MAX_RULES} rules.`
  return rules.value.some((r) => ruleError(r)) ? 'Fix the rules marked below.' : ''
})

const canSave = computed(() => !busy.value && !formError.value)

function payload(): AutoTagOptions | null {
  const out: AutoTagOptions = {
    folder_names: folderNames.value,
    rules: rules.value.map((r) => ({
      tag: r.tag.trim(),
      ...(r.path.trim() ? { path: r.path.trim() } : {}),
      ...(r.file.trim() ? { file: r.file.trim() } : {}),
    })),
  }
  return out.folder_names || out.rules?.length ? out : null
}

async function save() {
  if (!canSave.value) return
  busy.value = true
  try {
    const o = await patchOptions({ auto_tags: payload() })
    setOptions(o)
    reset()
    pushToast('Saved. Albums are re-tagged now, and catalog posts follow.', 'success')
  } catch (e) {
    pushToast(errorMessage(e), 'error')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="panel settingsSection">
    <div class="panelHeader">
      <h2 class="panelTitle">Automatic tags</h2>
      <p class="panelDesc">
        Tags a sync gives albums by itself, beside the ones set by hand. They are worked out again at every sync and when
        this is saved. An album.json's <code>"tags"</code> are always applied.
      </p>
    </div>

    <ToggleSwitch v-model="folderNames" label="Tag albums with the names of the folders they sit in" :disabled="busy" />
    <p class="fieldHint autoHint">
      An album in <code>Media/Comics/Series</code> is tagged “Media” and “Comics”. Its own folder's name is left out.
    </p>

    <div class="autoRules">
      <div v-if="rules.length" class="autoRuleHead" aria-hidden="true">
        <span>Tag</span>
        <span>Folder</span>
        <span>File</span>
        <span></span>
      </div>
      <template v-for="(r, i) in rules" :key="r.key">
        <div class="autoRule">
          <input v-model="r.tag" type="text" :aria-label="`Rule ${i + 1} tag`" placeholder="comic" :disabled="busy" />
          <input
            v-model="r.path"
            type="text"
            class="mono"
            :aria-label="`Rule ${i + 1} folder`"
            placeholder="Media/Comics"
            spellcheck="false"
            :disabled="busy"
          />
          <input
            v-model="r.file"
            type="text"
            class="mono"
            :aria-label="`Rule ${i + 1} file pattern`"
            placeholder="*.txt"
            spellcheck="false"
            :disabled="busy"
          />
          <button type="button" class="btnCompact" :disabled="busy" :aria-label="`Remove rule ${i + 1}`" @click="removeRule(r.key)">
            Remove
          </button>
        </div>
        <span v-if="ruleError(r)" class="fieldError autoRuleError">{{ ruleError(r) }}</span>
      </template>
      <span v-if="!rules.length" class="fieldHint">No rules.</span>
    </div>
    <p class="fieldHint autoHint">
      A rule tags the albums that meet all it names. <strong>Folder</strong>: the album's folder is that one or sits
      below it, spelled as rule filters spell paths, root included, case ignored. <strong>File</strong>: the album has a
      file whose name fits the pattern, such as <code>notes.txt</code> or <code>*.json</code>. Only files kept as sidecar
      files are seen, so the pattern must match one of those above.
    </p>

    <div class="row">
      <button type="button" class="btnCompact" :disabled="busy || rules.length >= MAX_RULES" @click="addRule">Add rule</button>
      <button type="button" class="btnCompact btnPrimary" :disabled="!canSave" @click="save">{{ busy ? 'Saving…' : 'Save' }}</button>
      <button type="button" class="btnCompact" :disabled="busy" @click="reset">Revert</button>
      <span v-if="formError" class="fieldError">{{ formError }}</span>
    </div>
  </section>
</template>

<style scoped>
.autoHint {
  margin: var(--sp-2) 0 var(--sp-4);
}

.autoRules {
  display: flex;
  flex-direction: column;
  gap: var(--sp-2);
  margin-top: var(--sp-2);
}

.autoRuleHead,
.autoRule {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.5fr) minmax(0, 1fr) auto;
  gap: var(--sp-2);
  align-items: center;
}

.autoRuleHead {
  color: var(--text-muted);
  font-size: var(--fs-xs);
}

.autoRule input {
  width: 100%;
  min-width: 0;
}

.autoRuleError {
  margin-top: calc(-1 * var(--sp-1));
}

@media (max-width: 640px) {
  .autoRuleHead {
    display: none;
  }

  .autoRule {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
