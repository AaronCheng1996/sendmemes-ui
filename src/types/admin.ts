export type AlbumSendMode = 'Order' | 'Random' | 'Single' | 'Video' | 'Custom'

export type MediaKind = 'image' | 'video'

export type Album = {
  id: number
  name: string
  /** Full path of the album's folder from the walked root, root name included
   *  (e.g. "Media/Crawler/SomeArtist"). What a rule's album_filter matches. */
  source_path?: string
  /** The source's own id for the folder backing this album (a pCloud folderid).
   *  It survives a rename, which is how a sync keeps an album's rating and
   *  config when its folder is renamed. Absent until a sync has seen it. */
  folder_id?: number
  has_cover: boolean
  cover_image_id?: number
  send_mode: AlbumSendMode
  send_config_json?: string
  /** How sendmemes-web shows the album: '' (auto, follow the send mode),
   *  'grid', 'reader', or a viewer plugin's renderer id. Absent from a bot
   *  that predates it. */
  display?: string
  /** Free-form settings for the viewer and its plugins, a top-level key per
   *  plugin by convention. The bot stores them and never reads them. */
  attributes?: Record<string, unknown>
  /** Tags set by hand here. Absent from a bot that predates tags. */
  tags?: string[]
  /** Tags a sync gives the album from its folder: its album.json's "tags"
   *  and the Settings → Library layout rules. Read-only here. */
  auto_tags?: string[]
  positive_rating?: number
  preview_url?: string
  /** Set when a sync no longer finds the album's source folder. Such albums are
   *  hidden from this list by default, and skipped by scheduled delivery, until
   *  the folder reappears. */
  missing_since?: string
  /** How many live files the album holds. Computed by the list endpoint. */
  media_count?: number
  /** When the album's content last changed — its newest file's arrival. A send
   *  or a rating does not move it. Computed by the list endpoint. */
  updated_at?: string
}

export type Image = {
  id: number
  url: string
  source?: string
  guild_id?: string
  album_id?: number
  file_id?: number
  kind: MediaKind
  size_bytes?: number
  preview_url?: string
  /** Set when a sync no longer finds the file in its source. The row is kept so
   *  the file revives if it comes back; it is hidden from this list by default. */
  deleted_at?: string
}

export type Page<T> = {
  items: T[]
  total: number
  offset: number
  limit: number
}

/** How a rule fires. 'scheduled' and 'digest' run on send_interval; the event
 *  triggers are posted by a sync when it finds something new. 'catalog' keeps
 *  one forum post per album, opened by a sync or by a backfill. 'digest' and
 *  'catalog' need a bot that knows them (older bots reject them on save). */
export type TriggerType = 'new_album' | 'new_files' | 'scheduled' | 'digest' | 'catalog'

/** How a scheduled rule picks its album. 'rating' weights each album by
 *  1 + max(rating, 0). Absent on older bots, which always draw uniformly. */
export type RuleSelection = 'uniform' | 'rating'

/** Narrows a rule to part of the library by folder path and by tag. Absent,
 *  or both modes 'all', covers every album. A path matches the folder itself
 *  and everything under it; a tag matches an album's own and automatic tags,
 *  case ignored. An album must pass both halves. */
export type AlbumPathFilter = {
  mode?: 'all' | 'include' | 'exclude'
  paths?: string[]
  /** 'include' keeps the albums carrying any of tags, 'exclude' those
   *  carrying none. A bot that predates tags drops these on save. */
  tag_mode?: 'all' | 'include' | 'exclude'
  tags?: string[]
}

/** One tag with how many albums carry it, by hand and from a sync. */
export type TagCount = {
  tag: string
  albums: number
  manual: number
  auto: number
}

/** The send-config fields a batch edit can set. A key left out keeps each
 *  album's value; null resets an inherit-able field; a zero value clears the rest. */
export type AlbumConfigPatch = {
  batch_size?: number
  include_cover?: boolean | null
  ordered?: boolean
  caption?: string
  nsfw?: boolean
  title?: string
  use_embed?: boolean | null
}

/** One change laid over many albums by the Albums page's batch edit. */
export type AlbumBatchChange = {
  /** Omitted keeps each album's own mode. */
  send_mode?: AlbumSendMode
  config?: AlbumConfigPatch
  /** Omitted keeps each album's own display; '' sets it back to auto. */
  display?: string
  /** Merged one top-level key at a time; a key set to null is removed. */
  attributes?: Record<string, unknown>
  /** Given to every album's own tags; remove_tags taken from each. A tag in
   *  both is removed. */
  add_tags?: string[]
  remove_tags?: string[]
}

export type DeliveryRule = {
  id: number
  name: string
  guild_id: string
  trigger_type: TriggerType
  channel_id: string
  send_interval?: string
  history_size: number
  enabled: boolean
  /** Scheduled rules only. Missing on a bot that predates weighted selection. */
  selection?: RuleSelection
  /** Scheduled rules only: one send mode for every album the rule draws, or ''
   *  to let each album post in its own. Missing on a bot that predates it. */
  send_mode?: AlbumSendMode | ''
  /** Presentation overrides; unset fields inherit the app defaults. */
  message_style?: MessageStyle
  /** Which albums the rule applies to; unset means all of them. */
  album_filter?: AlbumPathFilter
  created_at?: string
  updated_at?: string
  /** Computed on read for timed rules (scheduled, digest); never persisted. */
  next_run_at?: string
  schedule_description?: string
}

export type SyncSettings = {
  sync_interval: string
  message_style?: MessageStyle
}

/**
 * One layer of message presentation; layers merge per field in the order
 * app defaults → delivery rule → album. An omitted key means "inherit".
 */
export type MessageStyle = {
  use_embed?: boolean | null
  title?: string
  body?: string
  /** Embed-only options, ignored when the resolved format is plain text. */
  color?: string
  footer?: string
  author?: string
  url?: string
  show_image?: boolean | null
  show_thumbnail?: boolean | null
  show_timestamp?: boolean | null
}

/** album_created and files_added report discovered content and can be delivered
 *  to Discord; the rest report what a sync took away (or renamed) and are only
 *  ever shown in the activity log. */
export type SyncEventType = 'album_created' | 'files_added' | 'album_renamed' | 'album_missing' | 'files_removed' | 'files_replaced'

export type SyncEvent = {
  id: number
  event_type: SyncEventType
  album_id?: number
  album_name: string
  new_images: number
  new_videos: number
  /** Files the run soft-deleted because the source no longer lists them. */
  removed_images: number
  removed_videos: number
  /** The album's former name, on a rename event. */
  previous_name?: string
  /** Sample of the file names the event is about: discovered ones for an add
   *  event, removed ones for a removal. Capped, not exhaustive. */
  file_names?: string[]
  created_at: string
}

export type TaskRunStatus = 'running' | 'succeeded' | 'failed'

/** One execution worth reviewing later: a scheduled send, a sync run, or a pass
 *  reported by an external client such as the crawler. Run-shaped rather than
 *  line-shaped — the table shows `summary` and expands `detail`. */
export type TaskRun = {
  id: number
  /** Who ran it: 'scheduled_send', 'sync', or whatever a client calls itself. */
  source: string
  /** What it ran on: a rule name, an artist, a channel. */
  task?: string
  status: TaskRunStatus
  started_at: string
  finished_at?: string
  summary?: string
  detail?: Record<string, unknown>
  error?: string
  created_at: string
}

export type ManualScheduleTriggerResult = {
  triggered: boolean
  album_id?: number
  album_name?: string
  channel_id?: string
  message_id?: string
}

export type SystemStatus = {
  server_time: string
  database_status: string
  discord_connected: boolean
  discord_user?: string
  sync_interval: string
  rule_count: number
  next_scheduled_run?: string
  last_sync_at?: string
  album_count: number
  image_count: number
  video_count: number
}

export type JobStatus = 'running' | 'succeeded' | 'failed'

export type JobKind = 'send_test' | 'schedule_send' | 'sync' | 'catalog_backfill'

export type Job = {
  id: string
  kind: JobKind
  label: string
  status: JobStatus
  started_at: string
  finished_at?: string
  error?: string
  result?: Record<string, unknown>
}

// ---------------------------------------------------------------------------
// Endpoints added in the 2026-12 release. A bot older than that answers them
// with a plain 404; the pages check ApiError.unsupported and say so instead of
// failing.

/** GET /v1/admin/schedule/next-runs — validates an interval while it is typed.
 *  An invalid interval is a 200 with valid:false, not an HTTP error. */
export type NextRuns = {
  valid: boolean
  error: string
  description: string
  next_runs: string[]
}

/** GET /v1/admin/delivery-rules/:id/preview — what the saved rule would do next. */
export type RulePreview = {
  rule_id: number
  trigger_type: TriggerType
  selection: RuleSelection
  next_runs: string[]
  interval_error: string
  /** Live albums the rule's album filter covers. */
  albums_in_scope: number
  /** Of those, how many the next draw may pick (the history window excluded). */
  eligible_albums: number
  /** Catalog rules: albums in scope with files that the forum has no post for
   *  yet — what a backfill would post. Absent on older bots. */
  catalog_unposted?: number
  /** The history window: albums sent most recently, skipped by the next draw. */
  recent: { album_id: number; album_name: string; last_sent_at: string }[]
  /** What the next draw could pick, most likely first, at most 20. When nothing
   *  is eligible this is the fallback pool the bot draws from instead. */
  candidates: {
    album_id: number
    album_name: string
    positive_rating: number
    media_count: number
    probability: number
  }[]
}

export type StatsAlbumRow = {
  album_id: number
  album_name: string
  positive_rating: number
  media_count: number
  last_sent_at: string | null
}

export type StatsDay = {
  /** YYYY-MM-DD in the requested time zone. */
  date: string
  new_images: number
  new_videos: number
  scheduled_sends: number
  sync_runs: number
  failed_runs: number
}

/** GET /v1/admin/stats */
export type Stats = {
  generated_at: string
  days: number
  tz: string
  library: {
    albums: number
    missing_albums: number
    images: number
    videos: number
    bytes: number
    deleted_files: number
  }
  /** Grouped by the first segment of the album's source path ("(none)" when it has none). */
  folders: { path: string; albums: number; images: number; videos: number; bytes: number }[]
  /** Exactly `days` entries, oldest first, ending today in `tz`. Run counts
   *  come from task_runs, which keeps 30 days — older days read 0. */
  daily: StatsDay[]
  top_rated: StatsAlbumRow[]
  /** Never-sent albums first. */
  least_recently_sent: StatsAlbumRow[]
  /** Album count per send mode. */
  send_modes: Record<string, number>
}

/** One privileged action, as recorded by admin_audit_logs. */
export type AuditLog = {
  id: number
  actor: string
  action: string
  target_type: string
  target_id: string
  metadata: Record<string, unknown> | null
  created_at: string
}

/** GET/PUT /v1/admin/alert-settings */
export type AlertSettings = {
  enabled: boolean
  /** The channel alerts go to: the stored one, or the env fallback. */
  channel_id: string
  /** Where channel_id came from. 'none' means alerts have nowhere to go. */
  source: 'settings' | 'env' | 'none'
  /** DISCORD_ALERT_CHANNEL_ID, what an empty stored channel falls back to. */
  env_channel_id: string
}

/** GET /v1/admin/image-text/status — how far the OCR reader has got. Only live
 *  pictures from a managed media source count; videos are never read. */
export type ImageTextStatus = {
  /** Pictures the reader can work on. */
  images: number
  /** Read, with or without anything found; corrected ones included. */
  done: number
  /** Read, and the reader found some text. */
  with_text: number
  /** Failed, and will be tried again. */
  failed: number
  /** Failed IMAGE_TEXT_MAX_ATTEMPTS times; left alone until a retry. */
  given_up: number
  /** Corrected by hand; the reader never overwrites these. */
  edited: number
  /** What the next passes will read: never tried, or failed with attempts left. */
  pending: number
  /** The reader's newest run (source image_text); absent before its first. */
  last_run?: TaskRun | null
}

/** A picture without any text is 'done' with empty text, not pending. */
export type ImageTextState = 'done' | 'failed'

/** GET/PATCH /v1/admin/images/:id/text — what was read off one picture. */
export type ImageText = {
  image_id: number
  status: ImageTextState
  /** The words in reading order, one line per row of text. */
  text: string
  /** A Traditional Chinese copy of Simplified text, for search; empty when the
   *  conversion changed nothing, and after a correction by hand. */
  text_hant: string
  /** The reader's model, or 'manual' for text typed on the dashboard. */
  engine: string
  attempts: number
  error: string
  edited: boolean
  created_at: string
  updated_at: string
}

/** 'failed' re-queues failed and given-up pictures; 'all' every picture not
 *  corrected by hand. */
export type ImageTextResetScope = 'failed' | 'all'

/** done/failed/running come from a run that started today; upcoming is a fire
 *  time still to come before midnight. */
export type TodayState = 'done' | 'failed' | 'running' | 'upcoming'

/** One send on the Overview's today timeline. */
export type TodayItem = {
  at: string
  state: TodayState
  /** 0 when a run matches no rule, e.g. a manual send to a channel no rule owns. */
  rule_id: number
  rule_name: string
  trigger_type: 'scheduled' | 'digest'
  channel_id: string
  /** The album a scheduled send picked, once it got that far. */
  album_name?: string
  run_id?: number
  summary?: string
}

/** GET /v1/admin/overview — the Overview page in one request. */
export type Overview = {
  generated_at: string
  tz: string
  /** Oldest first: today's runs (at most 48, the newest), then today's
   *  remaining fire times (at most 48, the soonest). */
  today: TodayItem[]
  /** Runs of today left out of `today`, the oldest ones. */
  today_earlier: number
  /** Fire times of today past the cap. */
  today_more: number
  /** The first fire from midnight on; null when no timed rule is enabled. */
  next_after_today: TodayItem | null
  /** The albums the soonest scheduled send most likely picks, most likely
   *  first. `rule_id` says which rule's send that is. */
  next_likely: {
    rule_id: number
    album_id: number
    album_name: string
    positive_rating: number
    media_count: number
    probability: number
  }[]
  /** Newest failed runs of the last 7 days, any source, at most 5. */
  failures: { id: number; source: string; task: string; summary: string; error: string; started_at: string }[]
  failed_24h: number
  failed_7d: number
  health: {
    database_status: string
    discord_connected: boolean
    discord_user: string
    last_sync_at: string | null
    /** The newest sync run's status; empty when only a sync event was found. */
    last_sync_status: '' | TaskRunStatus
    sync_interval: string
    alerts_enabled: boolean
    alerts_channel_set: boolean
  }
  library: { albums: number; images: number; videos: number; new_today: number }
  /** The last 7 days, oldest first, ending today in `tz`. */
  daily: { date: string; scheduled_sends: number; new_files: number; failed_runs: number }[]
  recent_events: SyncEvent[]
}

/** One send mode, as GET /meta describes it. */
export type SendModeSpec = {
  mode: AlbumSendMode
  help: string
  /** The mode posts only videos, so an album without one has nothing to post. */
  needs_video: boolean
  color: number
  /** How the viewer shows an album in this mode when its display is auto. */
  display?: string
}

/** One built-in album display, as GET /meta describes it. */
export type DisplaySpec = {
  value: string
  label: string
  help: string
}

/** One trigger type, as GET /meta describes it. */
export type TriggerSpec = {
  type: TriggerType
  label: string
  help: string
  fires_on_schedule: boolean
  sync_event?: string
  uses_send_mode: boolean
  uses_history: boolean
  uses_selection: boolean
  needs_forum: boolean
  /** The caption context its posts render with. */
  tokens: string
}

export type SelectionSpec = { selection: RuleSelection; label: string; help: string }

export type CaptionToken = { token: string; group: string; help: string; sample: string }

export type CaptionContextSpec = { name: string; label: string; groups: string[] }

/** What the bot build offers: the lists the dashboard's menus come from. */
export type AppMeta = {
  send_modes: SendModeSpec[]
  triggers: TriggerSpec[]
  selections: SelectionSpec[]
  caption_tokens: CaptionToken[]
  caption_contexts: CaptionContextSpec[]
  displays: DisplaySpec[]
  api_scopes: APIScopeSpec[]
  event_types: EventTypeSpec[]
}

/** One kind of event the bot publishes, as GET /meta describes it. */
export type EventTypeSpec = {
  type: string
  help: string
  /** Whether it changes what the viewer shows (and is in its feed). */
  viewer: boolean
}

/** An outbound webhook. Its signing secret is sent only when made or rotated. */
export type Webhook = {
  id: number
  name: string
  url: string
  /** Empty means every event type. */
  event_types: string[]
  enabled: boolean
  /** The id of the last event it was sent. */
  cursor: number
  /** Failed deliveries in a row; the queue waits while this is above zero. */
  failures: number
  next_attempt_at?: string
  last_status?: number
  last_error?: string
  last_delivered_at?: string
  created_at: string
  updated_at: string
}

/** The fields a webhook write may carry; the ones left out keep their value. */
export type WebhookWrite = {
  name?: string
  url?: string
  event_types?: string[]
  enabled?: boolean
  rotate_secret?: boolean
}

/**
 * A Discord command added from the dashboard: the bot posts each call to its
 * URL and posts back what the service answers. Its signing secret is sent
 * only when made or rotated.
 */
export type CustomCommand = {
  id: number
  name: string
  description: string
  url: string
  /** The description of its one text argument; empty when it takes none. */
  input: string
  input_required: boolean
  /** Only members with Manage Channels may run it. */
  manage: boolean
  enabled: boolean
  last_status?: number
  last_error?: string
  last_called_at?: string
  created_at: string
  updated_at: string
}

/** The fields a custom command write may carry; the ones left out keep their value. */
export type CustomCommandWrite = {
  name?: string
  description?: string
  url?: string
  input?: string
  input_required?: boolean
  manage?: boolean
  enabled?: boolean
  rotate_secret?: boolean
}

/** One thing an API key may do, as GET /meta describes it. */
export type APIScopeSpec = {
  scope: string
  help: string
}

/** A per-client API key. The secret is never sent back after creation. */
export type APIKey = {
  id: number
  name: string
  /** The first characters of the secret, to tell keys apart. */
  prefix: string
  scopes: string[]
  created_by?: string
  created_at: string
  last_used_at?: string
  revoked_at?: string
}

/** Runtime options kept as one JSON document (GET/PATCH /options). */
export type AppOptions = {
  /** Reactions that rate an album; empty means any reaction does. */
  rating_emojis?: string[]
  /** The renderers the viewer sites' plugins register, offered by name in
   *  the album editor. An album may still name any renderer id. */
  viewer_displays?: DisplaySpec[]
  /** A JSON Schema the album editor builds its attributes form from; null
   *  in a patch clears it. */
  album_attributes_schema?: AttributeSchema | null
  /** File name patterns a sync keeps with their album besides pictures and
   *  videos. Unset means ["album.json"]; an empty list keeps none. */
  sidecar_files?: string[]
  /** Folders whose subfolders all belong to the folder's own album. */
  album_merge_paths?: string[]
  /** How a sync tags albums by itself, besides an album.json's "tags".
   *  null in a patch clears it. */
  auto_tags?: AutoTagOptions | null
}

/** A sync's automatic tags. */
export type AutoTagOptions = {
  /** Give every album the names of the folders it sits in, the library
   *  root's included and its own folder left out. */
  folder_names?: boolean
  rules?: AutoTagRule[]
}

/** Gives tag to every album meeting all of its conditions (at least one). */
export type AutoTagRule = {
  tag: string
  /** The album's folder is this path or sits below it. */
  path?: string
  /** The album has a sidecar file matching this name pattern. Only files
   *  the sidecar_files option keeps are seen. */
  file?: string
}

/** How far the annotation workers of one kind have got. */
export type AnnotationKindStatus = {
  kind: string
  done: number
  failed: number
  /** Failed as often as the bot offers a file. */
  given_up: number
  updated_at?: string
}

/** A sidecar file: one a sync keeps with its album besides pictures and
 *  videos. */
export type AlbumFile = {
  name: string
  size: number
  updated_at: string
  /** Whether its text is kept (UTF-8, at most 64 KiB). */
  has_content: boolean
  /** Why there is no content, or why an album.json was not applied. */
  error?: string
  content?: string
}

/** The parts of a JSON Schema the attributes form reads; the rest is kept
 *  but ignored. */
export type AttributeSchema = {
  type?: string | string[]
  title?: string
  description?: string
  enum?: unknown[]
  items?: AttributeSchema
  properties?: Record<string, AttributeSchema>
  required?: string[]
  [other: string]: unknown
}

/** A page of another service the bot serves at `path` (EXT_PAGES). */
export type ExtPage = {
  name: string
  title: string
  path: string
  /** Set for a page that views albums: the sidecar file patterns (globs,
   *  case ignored) that make an album one of its. */
  albums?: string[]
  /** Where in the page one album is shown, relative to the page, with {id}
   *  for its id. Set together with albums. */
  album_path?: string
}
