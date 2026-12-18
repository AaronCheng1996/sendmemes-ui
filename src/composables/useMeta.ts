import { ref } from 'vue'

import { adminFetch, isUnsupported } from '../services/adminApi'
import type { AppMeta } from '../types/admin'

/**
 * What a bot from before GET /meta offers. Only used against such a bot: a
 * current one describes itself, so a mode or trigger added there shows up here
 * without a dashboard release.
 */
const FALLBACK: AppMeta = {
  send_modes: [
    { mode: 'Random', help: 'A random handful of the album per send', needs_video: false, color: 0x5390ff, display: 'grid' },
    { mode: 'Single', help: 'One file per send', needs_video: false, color: 0x2ecc71, display: 'grid' },
    { mode: 'Order', help: 'The album in order, a batch per send', needs_video: false, color: 0x9b59b6, display: 'reader' },
    { mode: 'Video', help: 'Only the album’s videos', needs_video: true, color: 0xe67e22, display: 'grid' },
    { mode: 'Custom', help: 'The album’s own send settings', needs_video: false, color: 0x1abc9c, display: 'grid' },
  ],
  triggers: [
    {
      type: 'scheduled', label: 'Scheduled', help: 'Posts an album from the library on a timer.',
      fires_on_schedule: true, uses_send_mode: true, uses_history: true, uses_selection: true, needs_forum: false, tokens: 'scheduled',
    },
    {
      type: 'digest', label: 'Digest', help: 'Posts a recap of what arrived since the last one.',
      fires_on_schedule: true, uses_send_mode: false, uses_history: false, uses_selection: false, needs_forum: false, tokens: 'digest',
    },
    {
      type: 'new_album', label: 'New album', help: 'Announces each album a sync discovers.', sync_event: 'album_created',
      fires_on_schedule: false, uses_send_mode: false, uses_history: false, uses_selection: false, needs_forum: false, tokens: 'discovery',
    },
    {
      type: 'new_files', label: 'New files', help: 'Posts the files a sync adds to an existing album.', sync_event: 'files_added',
      fires_on_schedule: false, uses_send_mode: false, uses_history: false, uses_selection: false, needs_forum: false, tokens: 'discovery',
    },
    {
      type: 'catalog', label: 'Album catalog', help: 'Keeps one forum post per album and adds its new files to it.',
      fires_on_schedule: false, uses_send_mode: true, uses_history: false, uses_selection: false, needs_forum: true, tokens: 'scheduled',
    },
  ],
  selections: [
    { selection: 'uniform', label: 'Uniform', help: 'Every eligible album is equally likely' },
    { selection: 'rating', label: 'Weighted by rating', help: 'Weight = 1 + rating; negative ratings count as 0' },
  ],
  caption_tokens: [
    { token: '{rule}', group: 'common', help: 'the rule name', sample: 'this rule' },
    { token: '{channel}', group: 'common', help: 'a link to the channel', sample: '#memes' },
    { token: '{date}', group: 'common', help: 'today, 2026-12-12', sample: '2026-12-12' },
    { token: '{time}', group: 'common', help: 'the time, 20:00', sample: '20:00' },
    { token: '{datetime}', group: 'common', help: 'date and time', sample: '2026-12-12 20:00' },
    { token: '{weekday}', group: 'common', help: 'the day, Saturday', sample: 'Saturday' },
    { token: '{album}', group: 'album', help: 'the album name', sample: '貓貓' },
    { token: '{album_id}', group: 'album', help: 'the album’s id', sample: '12' },
    { token: '{shown}', group: 'album', help: 'files in this message', sample: '4' },
    { token: '{album_images}', group: 'album', help: 'images the album holds', sample: '86' },
    { token: '{album_videos}', group: 'album', help: 'videos the album holds', sample: '3' },
    { token: '{album_total}', group: 'album', help: 'files the album holds', sample: '89' },
    { token: '{mode}', group: 'scheduled', help: 'the send mode', sample: 'Random' },
    { token: '{rating}', group: 'scheduled', help: 'the album’s rating', sample: '8' },
    { token: '{last_sent}', group: 'scheduled', help: 'when the album was last sent', sample: '2026-12-12 09:00' },
    { token: '{new_images}', group: 'discovery', help: 'images this sync found', sample: '12' },
    { token: '{new_videos}', group: 'discovery', help: 'videos this sync found', sample: '1' },
    { token: '{new_total}', group: 'discovery', help: 'files this sync found', sample: '13' },
    { token: '{period}', group: 'digest', help: 'the period covered, 12/05 – 12/12', sample: '12/05 – 12/12' },
    { token: '{period_start}', group: 'digest', help: 'start of the period', sample: '2026-12-05 20:00' },
    { token: '{period_end}', group: 'digest', help: 'end of the period', sample: '2026-12-12 20:00' },
    { token: '{new_album_count}', group: 'digest', help: 'albums created in the period', sample: '3' },
    { token: '{new_image_count}', group: 'digest', help: 'images added in the period', sample: '128' },
    { token: '{new_video_count}', group: 'digest', help: 'videos added in the period', sample: '6' },
    { token: '{new_file_count}', group: 'digest', help: 'files added in the period', sample: '134' },
    { token: '{new_albums}', group: 'digest', help: 'list of new albums (10 at most, then "…and N more")', sample: '• 城堡 — 42 images\n• 紅石 — 12 images, 3 videos\n• 抽卡 — 7 images' },
    { token: '{updated_album_count}', group: 'digest', help: 'existing albums that gained files', sample: '5' },
    { token: '{updated_albums}', group: 'digest', help: 'list of albums that gained files', sample: '• Vtuber — +31 images\n• 迷因精選 — +18 images\n…and 3 more' },
    { token: '{sent_album_count}', group: 'digest', help: 'albums posted in the period', sample: '14' },
    { token: '{top_albums}', group: 'digest', help: 'the five best-rated albums, "1. name (rating)"', sample: '1. 迷因精選 (12)\n2. Vtuber (9)\n3. 貓貓 (8)\n4. 貓咪梗 (7)\n5. 城堡 (6)' },
    { token: '{library_albums}', group: 'digest', help: 'albums in the library', sample: '23' },
    { token: '{library_images}', group: 'digest', help: 'images in the library', sample: '5611' },
    { token: '{library_videos}', group: 'digest', help: 'videos in the library', sample: '209' },
    { token: '{library_total}', group: 'digest', help: 'files in the library', sample: '5820' },
  ],
  caption_contexts: [
    { name: 'scheduled', label: 'Album posts', groups: ['album', 'scheduled', 'common'] },
    { name: 'discovery', label: 'New album / files', groups: ['album', 'discovery', 'common'] },
    { name: 'digest', label: 'Digests', groups: ['digest', 'common'] },
  ],
  displays: [
    { value: '', label: 'Auto', help: 'Follow the send mode: Order reads as a comic, the rest as a grid' },
    { value: 'grid', label: 'Grid', help: 'A thumbnail grid' },
    { value: 'reader', label: 'Reader', help: 'A vertical reader, page after page' },
  ],
  // A bot older than per-client keys has none; the panel says so.
  api_scopes: [],
  event_types: [],
}

const meta = ref<AppMeta>(FALLBACK)
let loading: Promise<void> | null = null

/**
 * Loads the bot's own description once per connection. Until it arrives, and
 * against a bot too old to have one, the built-in lists stand in.
 */
export function loadMeta(force = false): Promise<void> {
  if (loading && !force) return loading
  loading = (async () => {
    try {
      // A list a bot predates is filled from the fallback, so a dashboard
      // newer than its bot still renders every menu.
      meta.value = { ...FALLBACK, ...((await adminFetch('/v1/admin/meta')) as Partial<AppMeta>) }
    } catch (e) {
      if (!isUnsupported(e)) loading = null // try again next time
      meta.value = FALLBACK
    }
  })()
  return loading
}

/** The bot's AppMeta, reactive: reading it inside a computed or a template
 *  re-renders once the real one replaces the fallback. */
export function useMeta() {
  return meta
}
