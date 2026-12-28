import { useMeta } from '../composables/useMeta'
import type { DeliveryRuleInput } from '../services/adminApi'
import type { AlbumPathFilter, DeliveryRule, MessageStyle, RuleSelection, TriggerType } from '../types/admin'
import type { RuleSendMode } from './sendModes'

/** Every optional flag is a tri-state so "inherit" stays distinct from "off". */
export type Tri = 'inherit' | 'on' | 'off'

export type FilterMode = 'all' | 'include' | 'exclude'

/** The rule editor's form state: the API rule flattened into plain fields. */
export type RuleDraft = {
  name: string
  guild_id: string
  trigger_type: TriggerType
  channel_id: string
  send_interval: string
  history_size: number
  enabled: boolean
  selection: RuleSelection
  send_mode: RuleSendMode
  use_embed: Tri
  title: string
  body: string
  color: string
  footer: string
  author: string
  url: string
  show_image: Tri
  show_thumbnail: Tri
  show_timestamp: Tri
  album_filter_mode: FilterMode
  /** One path per line in the form; split on save. */
  album_paths: string
  tag_filter_mode: FilterMode
  album_tags: string[]
}

/** Every trigger type the bot knows, as the rule editor offers them. */
export function triggers(): { value: TriggerType; label: string; description: string }[] {
  return useMeta().value.triggers.map((t) => ({ value: t.type, label: t.label, description: t.help }))
}

export function triggerLabel(t: string): string {
  return useMeta().value.triggers.find((x) => x.type === t)?.label ?? t
}

/** The rules that run on send_interval (scheduled, digest); the others fire
 *  from a sync or a backfill. */
export function isTimed(t: string): boolean {
  return useMeta().value.triggers.find((x) => x.type === t)?.fires_on_schedule ?? false
}

function triToApi(v: Tri): boolean | null {
  if (v === 'on') return true
  if (v === 'off') return false
  return null
}

function triFromApi(v: boolean | null | undefined): Tri {
  if (v === true) return 'on'
  if (v === false) return 'off'
  return 'inherit'
}

export function splitPaths(raw: string): string[] {
  return raw
    .split('\n')
    .map((p) => p.trim().replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
}

/** Builds the album scope payload. A mode with no paths (or no tags) is sent
 *  as "all": a half-filled form should widen the rule, never silence it. The
 *  tag half is left out when it narrows nothing, so a bot that predates tags
 *  sees the payload it always did. */
export function draftToFilter(d: RuleDraft): AlbumPathFilter {
  const paths = splitPaths(d.album_paths)
  const out: AlbumPathFilter =
    d.album_filter_mode === 'all' || paths.length === 0 ? { mode: 'all' } : { mode: d.album_filter_mode, paths }
  const tags = d.album_tags.map((t) => t.trim()).filter(Boolean)
  if (d.tag_filter_mode !== 'all' && tags.length) {
    out.tag_mode = d.tag_filter_mode
    out.tags = tags
  }
  return out
}

/** Builds the style payload; empty fields keep inheriting. */
export function draftToStyle(d: RuleDraft): MessageStyle {
  return {
    use_embed: triToApi(d.use_embed),
    title: d.title,
    body: d.body,
    color: d.color.trim() && !d.color.trim().startsWith('#') ? `#${d.color.trim()}` : d.color.trim(),
    footer: d.footer,
    author: d.author,
    url: d.url.trim(),
    show_image: triToApi(d.show_image),
    show_thumbnail: triToApi(d.show_thumbnail),
    show_timestamp: triToApi(d.show_timestamp),
  }
}

export function blankDraft(): RuleDraft {
  return {
    name: '',
    guild_id: '',
    trigger_type: 'scheduled',
    channel_id: '',
    send_interval: '6h',
    history_size: 10,
    enabled: true,
    selection: 'uniform',
    send_mode: '',
    use_embed: 'inherit',
    title: '',
    body: '',
    color: '',
    footer: '',
    author: '',
    url: '',
    show_image: 'inherit',
    show_thumbnail: 'inherit',
    show_timestamp: 'inherit',
    album_filter_mode: 'all',
    album_paths: '',
    tag_filter_mode: 'all',
    album_tags: [],
  }
}

export function toDraft(r: DeliveryRule): RuleDraft {
  return {
    name: r.name,
    guild_id: r.guild_id,
    trigger_type: r.trigger_type,
    channel_id: r.channel_id,
    send_interval: r.send_interval ?? '',
    history_size: r.history_size,
    enabled: r.enabled,
    selection: r.selection ?? 'uniform',
    send_mode: r.send_mode ?? '',
    use_embed: triFromApi(r.message_style?.use_embed),
    title: r.message_style?.title ?? '',
    body: r.message_style?.body ?? '',
    color: r.message_style?.color ?? '',
    footer: r.message_style?.footer ?? '',
    author: r.message_style?.author ?? '',
    url: r.message_style?.url ?? '',
    show_image: triFromApi(r.message_style?.show_image),
    show_thumbnail: triFromApi(r.message_style?.show_thumbnail),
    show_timestamp: triFromApi(r.message_style?.show_timestamp),
    album_filter_mode: r.album_filter?.mode ?? 'all',
    album_paths: (r.album_filter?.paths ?? []).join('\n'),
    tag_filter_mode: r.album_filter?.tag_mode ?? 'all',
    album_tags: [...(r.album_filter?.tags ?? [])],
  }
}

export function draftToInput(d: RuleDraft): DeliveryRuleInput {
  const timed = isTimed(d.trigger_type)
  return {
    name: d.name.trim(),
    guild_id: d.guild_id.trim(),
    trigger_type: d.trigger_type,
    channel_id: d.channel_id.trim(),
    send_interval: timed ? d.send_interval.trim() : '',
    history_size: d.trigger_type === 'scheduled' ? Math.max(0, Math.floor(Number(d.history_size) || 0)) : 0,
    enabled: d.enabled,
    selection: d.trigger_type === 'scheduled' ? d.selection : 'uniform',
    send_mode: d.trigger_type === 'scheduled' ? d.send_mode : '',
    message_style: draftToStyle(d),
    album_filter: draftToFilter(d),
  }
}

/** A saved rule as a write payload, unchanged — for one-field edits such as
 *  the list page's on/off switch (PATCH replaces the whole rule). */
export function ruleToInput(r: DeliveryRule): DeliveryRuleInput {
  return {
    name: r.name,
    guild_id: r.guild_id,
    trigger_type: r.trigger_type,
    channel_id: r.channel_id,
    send_interval: r.send_interval ?? '',
    history_size: r.history_size,
    enabled: r.enabled,
    selection: r.selection ?? 'uniform',
    send_mode: r.send_mode ?? '',
    message_style: r.message_style ?? {},
    album_filter: r.album_filter ?? { mode: 'all' },
  }
}

/** One-line summary of a rule's album scope. */
export function filterLabel(f?: AlbumPathFilter): string {
  const mode = f?.mode ?? 'all'
  const paths = f?.paths ?? []
  const parts: string[] = []
  if (mode !== 'all' && paths.length) parts.push(`${mode === 'include' ? 'Only' : 'All except'} ${paths.join(', ')}`)
  const tagMode = f?.tag_mode ?? 'all'
  const tags = f?.tags ?? []
  if (tagMode !== 'all' && tags.length) parts.push(`${tagMode === 'include' ? 'tagged' : 'not tagged'} ${tags.join(', ')}`)
  if (!parts.length) return 'All albums'
  return parts.join('; ')
}

/** A Discord snowflake: digits only, 15–21 of them. */
export function isSnowflake(v: string): boolean {
  return /^\d{15,21}$/.test(v.trim())
}

export function isHexColor(v: string): boolean {
  return /^#?[0-9a-f]{6}$/i.test(v.trim())
}

/** Interval shortcuts offered under the field. */
export const INTERVAL_PRESETS: { label: string; value: string; for: TriggerType[] }[] = [
  { label: 'Every 6 hours', value: '6h', for: ['scheduled'] },
  { label: 'Every 12 hours', value: '0 */12 * * *', for: ['scheduled', 'digest'] },
  { label: 'Daily 09:00', value: '0 9 * * *', for: ['scheduled', 'digest'] },
  { label: 'Daily 21:00', value: '0 21 * * *', for: ['scheduled', 'digest'] },
  { label: 'Sundays 20:00', value: '0 20 * * 0', for: ['digest', 'scheduled'] },
]
