/**
 * Caption placeholders per delivery context, and sample values for the rule
 * editor's message preview. Must match the bot's token maps
 * (internal/controller/discord: albumTokens, discoveryTokens, digestTokens):
 * a placeholder the context does not have stays verbatim in the post.
 */

/** Every post has these. */
export const COMMON = ['{rule}', '{channel}', '{date}', '{time}', '{datetime}', '{weekday}']

/** Posts about one album: scheduled sends and discovery notifications. */
export const ALBUM = ['{album}', '{album_id}', '{shown}', '{album_images}', '{album_videos}', '{album_total}']

/** Album deliveries only — a discovery notification has no send mode to report. */
export const SCHEDULED_ONLY = ['{mode}', '{rating}', '{last_sent}']

/** Discovery notifications only — nothing is "new" about a scheduled re-send. */
export const DISCOVERY_ONLY = ['{new_images}', '{new_videos}', '{new_total}']

/** Digest rules: a recap of the period since the previous digest. */
export const DIGEST = [
  '{period}',
  '{period_start}',
  '{period_end}',
  '{new_album_count}',
  '{new_image_count}',
  '{new_video_count}',
  '{new_file_count}',
  '{new_albums}',
  '{updated_album_count}',
  '{updated_albums}',
  '{sent_album_count}',
  '{top_albums}',
  '{library_albums}',
  '{library_images}',
  '{library_videos}',
  '{library_total}',
]

export const PLACEHOLDER_HELP: Record<string, string> = {
  '{rule}': 'the rule name',
  '{channel}': 'a link to the channel',
  '{date}': 'today, 2026-12-12',
  '{time}': 'the time, 20:00',
  '{datetime}': 'date and time',
  '{weekday}': 'the day, Saturday',
  '{album}': 'the album name',
  '{album_id}': "the album's id",
  '{shown}': 'files in this message',
  '{album_images}': 'images the album holds',
  '{album_videos}': 'videos the album holds',
  '{album_total}': 'files the album holds',
  '{mode}': 'the send mode',
  '{rating}': "the album's rating",
  '{last_sent}': 'when the album was last sent',
  '{new_images}': 'images this sync found',
  '{new_videos}': 'videos this sync found',
  '{new_total}': 'files this sync found',
  '{period}': 'the period covered, 12/05 – 12/12',
  '{period_start}': 'start of the period',
  '{period_end}': 'end of the period',
  '{new_album_count}': 'albums created in the period',
  '{new_image_count}': 'images added in the period',
  '{new_video_count}': 'videos added in the period',
  '{new_file_count}': 'files added in the period',
  '{new_albums}': 'list of new albums (10 at most, then "…and N more")',
  '{updated_album_count}': 'existing albums that gained files',
  '{updated_albums}': 'list of albums that gained files',
  '{sent_album_count}': 'albums posted in the period',
  '{top_albums}': 'the five best-rated albums, "1. name (rating)"',
  '{library_albums}': 'albums in the library',
  '{library_images}': 'images in the library',
  '{library_videos}': 'videos in the library',
  '{library_total}': 'files in the library',
}

export type PlaceholderGroup = { label: string; tokens: string[] }

/** What the hint lists for a trigger; no trigger means the app-wide defaults. */
export function placeholderGroups(trigger?: string): PlaceholderGroup[] {
  if (trigger === 'scheduled' || trigger === 'catalog') return [{ label: 'Placeholders', tokens: [...ALBUM, ...SCHEDULED_ONLY, ...COMMON] }]
  if (trigger === 'new_album' || trigger === 'new_files') return [{ label: 'Placeholders', tokens: [...ALBUM, ...DISCOVERY_ONLY, ...COMMON] }]
  if (trigger === 'digest') return [{ label: 'Placeholders', tokens: [...DIGEST, ...COMMON] }]
  return [
    { label: 'Everywhere', tokens: COMMON },
    { label: 'Album posts', tokens: ALBUM },
    { label: 'Scheduled sends', tokens: SCHEDULED_ONLY },
    { label: 'New album / files', tokens: DISCOVERY_ONLY },
    { label: 'Digests', tokens: DIGEST },
  ]
}

/** Tokens that expand for a trigger. */
export function tokensFor(trigger: string): Set<string> {
  return new Set(placeholderGroups(trigger).flatMap((g) => g.tokens))
}

/** Fake but plausible values for the message preview. */
export function sampleValues(ruleName: string): Record<string, string> {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  const weekAgo = new Date(now.getTime() - 7 * 86400e3)
  return {
    '{rule}': ruleName || 'this rule',
    '{channel}': '#memes',
    '{date}': date,
    '{time}': time,
    '{datetime}': `${date} ${time}`,
    '{weekday}': now.toLocaleDateString('en', { weekday: 'long' }),
    '{album}': '貓貓',
    '{album_id}': '12',
    '{shown}': '4',
    '{album_images}': '86',
    '{album_videos}': '3',
    '{album_total}': '89',
    '{mode}': 'Random',
    '{rating}': '8',
    '{last_sent}': `${date} 09:00`,
    '{new_images}': '12',
    '{new_videos}': '1',
    '{new_total}': '13',
    '{period}': `${pad(weekAgo.getMonth() + 1)}/${pad(weekAgo.getDate())} – ${pad(now.getMonth() + 1)}/${pad(now.getDate())}`,
    '{period_start}': `${weekAgo.toISOString().slice(0, 10)} 20:00`,
    '{period_end}': `${date} 20:00`,
    '{new_album_count}': '3',
    '{new_image_count}': '128',
    '{new_video_count}': '6',
    '{new_file_count}': '134',
    '{new_albums}': '• 城堡 — 42 images\n• 紅石 — 12 images, 3 videos\n• 抽卡 — 7 images',
    '{updated_album_count}': '5',
    '{updated_albums}': '• Vtuber — +31 images\n• 迷因精選 — +18 images\n…and 3 more',
    '{sent_album_count}': '14',
    '{top_albums}': '1. 迷因精選 (12)\n2. Vtuber (9)\n3. 貓貓 (8)\n4. 貓咪梗 (7)\n5. 城堡 (6)',
    '{library_albums}': '23',
    '{library_images}': '5611',
    '{library_videos}': '209',
    '{library_total}': '5820',
  }
}

/** Expand the placeholders a trigger knows; leave the rest verbatim, like the bot. */
export function expand(text: string, trigger: string, values: Record<string, string>): string {
  const known = tokensFor(trigger)
  return text.replace(/\{[a-z_]+\}/g, (t) => (known.has(t) && values[t] !== undefined ? values[t] : t))
}
