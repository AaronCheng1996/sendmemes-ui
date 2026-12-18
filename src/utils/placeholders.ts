/**
 * Caption placeholders per delivery context, and sample values for the rule
 * editor's message preview. The lists come from the bot (GET /meta), so they
 * are always the bot's own: a placeholder the context does not have stays
 * verbatim in the post.
 */

import { useMeta } from '../composables/useMeta'

/** What the hint calls each group when listing all of them. */
const GROUP_LABELS: Record<string, string> = {
  common: 'Everywhere',
  album: 'Album posts',
  scheduled: 'Scheduled sends',
  discovery: 'New album / files',
  digest: 'Digests',
}

export type PlaceholderGroup = { label: string; tokens: string[] }

/** The help line of a placeholder, '' for an unknown one. */
export function placeholderHelp(token: string): string {
  return useMeta().value.caption_tokens.find((t) => t.token === token)?.help ?? ''
}

/** The caption context a trigger renders with. */
function contextOf(trigger: string): string | undefined {
  return useMeta().value.triggers.find((t) => t.type === trigger)?.tokens
}

/** Placeholders in the given groups, in the bot's order. */
function tokensIn(groups: string[]): string[] {
  return useMeta()
    .value.caption_tokens.filter((t) => groups.includes(t.group))
    .map((t) => t.token)
}

/** What the hint lists for a trigger; no trigger means the app-wide defaults. */
export function placeholderGroups(trigger?: string): PlaceholderGroup[] {
  const meta = useMeta().value
  const ctx = trigger ? meta.caption_contexts.find((c) => c.name === contextOf(trigger)) : undefined
  if (ctx) return [{ label: 'Placeholders', tokens: tokensIn(ctx.groups) }]

  const groups: string[] = []
  for (const t of meta.caption_tokens) if (!groups.includes(t.group)) groups.push(t.group)
  // "Everywhere" leads, the way the hint has always read.
  groups.sort((a, b) => Number(b === 'common') - Number(a === 'common'))
  return groups.map((g) => ({ label: GROUP_LABELS[g] ?? g, tokens: tokensIn([g]) }))
}

/** Tokens that expand for a trigger. */
export function tokensFor(trigger: string): Set<string> {
  return new Set(placeholderGroups(trigger).flatMap((g) => g.tokens))
}

/** Plausible values for the message preview: the bot's samples, with the
 *  rule's name and the current date and time put in. */
export function sampleValues(ruleName: string): Record<string, string> {
  const values: Record<string, string> = {}
  for (const t of useMeta().value.caption_tokens) values[t.token] = t.sample

  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  const weekAgo = new Date(now.getTime() - 7 * 86400e3)

  return {
    ...values,
    '{rule}': ruleName || 'this rule',
    '{date}': date,
    '{time}': time,
    '{datetime}': `${date} ${time}`,
    '{weekday}': now.toLocaleDateString('en', { weekday: 'long' }),
    '{last_sent}': `${date} 09:00`,
    '{period}': `${pad(weekAgo.getMonth() + 1)}/${pad(weekAgo.getDate())} – ${pad(now.getMonth() + 1)}/${pad(now.getDate())}`,
    '{period_start}': `${weekAgo.toISOString().slice(0, 10)} 20:00`,
    '{period_end}': `${date} 20:00`,
  }
}

/** Expand the placeholders a trigger knows; leave the rest verbatim, like the bot. */
export function expand(text: string, trigger: string, values: Record<string, string>): string {
  const known = tokensFor(trigger)
  return text.replace(/\{[a-z_]+\}/g, (t) => (known.has(t) && values[t] !== undefined ? values[t] : t))
}
