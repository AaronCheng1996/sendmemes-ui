import { useConnection } from '../composables/useConnection'
import type {
  APIKey,
  APIScopeSpec,
  AlertSettings,
  AppOptions,
  Album,
  AlbumBatchChange,
  AlbumFile,
  AnnotationKindStatus,
  AlbumPathFilter,
  AlbumSendMode,
  AuditLog,
  CustomCommand,
  CustomCommandWrite,
  DeliveryRule,
  EventTypeSpec,
  ExtPage,
  Image,
  ImageText,
  ImageTextResetScope,
  ImageTextStatus,
  Job,
  MessageStyle,
  NextRuns,
  Overview,
  Page,
  RulePreview,
  RuleSelection,
  Stats,
  SyncEvent,
  SyncSettings,
  SystemStatus,
  TagCount,
  TaskRun,
  Webhook,
  WebhookWrite,
} from '../types/admin'

const EMPTY_ALBUM_CONFIG = '{}'

/** What the album editor sends. display and attributes are left out unless
 *  given, and the bot then keeps the album's own. */
export type AlbumWrite = {
  name: string
  send_mode: AlbumSendMode
  send_config_json?: string
  display?: string
  attributes?: Record<string, unknown>
  /** Replaces the album's own tags; left out keeps them. */
  tags?: string[]
}

function albumWritePayload(input: AlbumWrite) {
  const sendConfigJSON = input.send_config_json?.trim() || EMPTY_ALBUM_CONFIG
  const out: Record<string, unknown> = { name: input.name, send_mode: input.send_mode, send_config_json: sendConfigJSON }
  if (input.display !== undefined) out.display = input.display
  if (input.attributes !== undefined) out.attributes = input.attributes
  if (input.tags !== undefined) out.tags = input.tags
  return out
}

function ensureNumber(v: string): number {
  return Number(v) || 0
}

export type SortOrder = 'asc' | 'desc'

export type AlbumListParams = {
  offset?: number
  limit?: number
  sortBy?: string
  sortOrder?: SortOrder
  filterField?: string
  filterQ?: string
  /** Include albums whose source folder disappeared (hidden by default). */
  includeMissing?: boolean
  /** Only albums carrying every one of these tags. */
  tags?: string[]
}

export type ImageListParams = {
  offset?: number
  limit?: number
  /** Server-side album scope (optional) */
  albumId?: string
  sortBy?: string
  sortOrder?: SortOrder
  filterField?: string
  filterQ?: string
  /** Include rows a sync soft-deleted (hidden by default). */
  includeDeleted?: boolean
}

function appendListQS(sp: URLSearchParams, p: { sortBy?: string; sortOrder?: SortOrder; filterField?: string; filterQ?: string }) {
  const sortBy = p.sortBy?.trim() || 'id'
  sp.set('sort_by', sortBy)
  sp.set('sort_order', p.sortOrder === 'desc' ? 'desc' : 'asc')
  const fq = (p.filterQ ?? '').trim()
  if (fq) {
    sp.set('filter_field', (p.filterField && p.filterField !== 'all' ? p.filterField : 'all') || 'all')
    sp.set('filter_q', fq)
  }
}

/**
 * A failed admin request. `unsupported` marks the one failure a page should not
 * treat as an error: an endpoint this bot does not have yet. Fiber answers an
 * unknown route with a plain-text 404, while a handler's own 404 ("rule not
 * found") carries the JSON {error} body — that difference tells them apart.
 */
export class ApiError extends Error {
  readonly status: number
  readonly unsupported: boolean

  constructor(message: string, status: number, unsupported = false) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.unsupported = unsupported
  }
}

/** True when `e` says the bot predates the endpoint that was called. */
export function isUnsupported(e: unknown): boolean {
  return e instanceof ApiError && e.unsupported
}

/** A readable message for any thrown value. */
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export async function adminFetch(path: string, init?: RequestInit) {
  const { normalizedBase, adminKey } = useConnection()
  const headers = new Headers(init?.headers || {})
  headers.set('Content-Type', 'application/json')
  headers.set('X-Admin-Key', adminKey.value)
  let res: Response
  try {
    res = await fetch(`${normalizedBase.value}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(`Cannot reach the bot at ${normalizedBase.value}`, 0)
  }
  if (!res.ok) {
    let errMsg = `${res.status} ${res.statusText}`.trim()
    let jsonError = false
    try {
      const payload = (await res.json()) as { error?: string }
      if (payload.error) {
        errMsg = payload.error
        jsonError = true
      }
    } catch {
      // A non-JSON body: Fiber's own "Cannot GET /…" for a route it lacks.
    }
    const unsupported = (res.status === 404 || res.status === 405) && !jsonError
    if (unsupported) errMsg = `This bot version has no ${init?.method ?? 'GET'} ${path.split('?')[0]} endpoint`
    throw new ApiError(errMsg, res.status, unsupported)
  }
  if (res.status === 204) return null
  return res.json()
}

export async function listAlbums(p: AlbumListParams = {}) {
  const sp = new URLSearchParams()
  sp.set('offset', String(p.offset ?? 0))
  sp.set('limit', String(p.limit ?? 50))
  if (p.includeMissing) sp.set('include_missing', '1')
  if (p.tags?.length) sp.set('tags', p.tags.join(','))
  appendListQS(sp, p)
  return (await adminFetch(`/v1/admin/albums?${sp}`)) as Page<Album>
}

/** Every tag albums carry, the most used first. A bot that predates tags
 *  answers 404 for "tags" as an album id; that reads as no tags. */
export async function listAlbumTags(includeMissing = false): Promise<TagCount[]> {
  try {
    const res = (await adminFetch(`/v1/admin/albums/tags${includeMissing ? '?include_missing=1' : ''}`)) as { items?: TagCount[] }
    return res.items ?? []
  } catch {
    return []
  }
}

export async function createAlbum(input: AlbumWrite) {
  return adminFetch('/v1/admin/albums', {
    method: 'POST',
    body: JSON.stringify(albumWritePayload(input)),
  })
}

export async function updateAlbum(id: number, input: AlbumWrite) {
  return adminFetch(`/v1/admin/albums/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(albumWritePayload(input)),
  })
}

/** Lay one change over many albums. The bot checks every album before it
 *  writes any, so a rejected batch has changed nothing. */
export async function updateAlbumsBatch(ids: number[], change: AlbumBatchChange) {
  return (await adminFetch('/v1/admin/albums/batch', {
    method: 'PATCH',
    body: JSON.stringify({ ids, ...change }),
  })) as { updated: number; albums: Album[] }
}

/**
 * Queue a one-off preview send as a background job; empty channel falls back to
 * the first enabled scheduled rule. Returns the created (running) job.
 */
export async function sendAlbumTest(albumId: number, channelId?: string) {
  return (await adminFetch(`/v1/admin/albums/${albumId}/send-test`, {
    method: 'POST',
    body: JSON.stringify({ channel_id: channelId?.trim() ?? '' }),
  })) as Job
}

export async function deleteAlbum(id: number) {
  return adminFetch(`/v1/admin/albums/${id}`, { method: 'DELETE' })
}

export async function listImages(p: ImageListParams = {}) {
  const sp = new URLSearchParams()
  sp.set('offset', String(p.offset ?? 0))
  sp.set('limit', String(p.limit ?? 50))
  const aid = p.albumId?.trim()
  if (aid) sp.set('album_id', aid)
  if (p.includeDeleted) sp.set('include_deleted', '1')
  appendListQS(sp, p)
  return (await adminFetch(`/v1/admin/images?${sp}`)) as Page<Image>
}

export async function createImage(input: {
  url: string
  source: string
  guild_id: string
  album_id: string
  file_id: string
}) {
  return adminFetch('/v1/admin/images', {
    method: 'POST',
    body: JSON.stringify({
      url: input.url.trim(),
      source: input.source.trim(),
      guild_id: input.guild_id.trim(),
      album_id: ensureNumber(input.album_id),
      file_id: ensureNumber(input.file_id),
    }),
  })
}

export async function updateImage(id: number, input: {
  url: string
  source: string
  guild_id: string
  album_id: string
  file_id: string
}) {
  return adminFetch(`/v1/admin/images/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({
      url: input.url.trim(),
      source: input.source.trim(),
      guild_id: input.guild_id.trim(),
      album_id: ensureNumber(input.album_id),
      file_id: ensureNumber(input.file_id),
    }),
  })
}

export async function deleteImage(id: number) {
  return adminFetch(`/v1/admin/images/${id}`, { method: 'DELETE' })
}

export type DeliveryRuleInput = {
  name: string
  guild_id: string
  trigger_type: string
  channel_id: string
  send_interval: string
  history_size: number
  enabled: boolean
  /** Always sent: PATCH replaces the whole rule, and a bot that knows the field
   *  reads a missing one as 'uniform'. An older bot ignores it. */
  selection: RuleSelection
  /** Always sent, for the same reason; '' lets each album post in its own mode. */
  send_mode: AlbumSendMode | ''
  message_style: MessageStyle
  /** Which albums the rule covers; omit or send {mode:'all'} for every album. */
  album_filter: AlbumPathFilter
}

export async function listRules() {
  return (await adminFetch('/v1/admin/delivery-rules')) as DeliveryRule[]
}

export async function getRule(id: number) {
  return (await adminFetch(`/v1/admin/delivery-rules/${id}`)) as DeliveryRule
}

/** Validate an interval and list its next fire times. Cheap: the rule editor
 *  calls it on every (debounced) keystroke. */
export async function getNextRuns(interval: string, count = 5, signal?: AbortSignal) {
  const sp = new URLSearchParams({ interval, count: String(count) })
  return (await adminFetch(`/v1/admin/schedule/next-runs?${sp}`, { signal })) as NextRuns
}

/** What a saved rule would do next: run times, scope and draw odds. */
export async function getRulePreview(id: number, count = 5) {
  return (await adminFetch(`/v1/admin/delivery-rules/${id}/preview?count=${count}`)) as RulePreview
}

export async function createRule(input: DeliveryRuleInput) {
  return (await adminFetch('/v1/admin/delivery-rules', {
    method: 'POST',
    body: JSON.stringify(input),
  })) as DeliveryRule
}

export async function updateRule(id: number, input: DeliveryRuleInput) {
  return (await adminFetch(`/v1/admin/delivery-rules/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })) as DeliveryRule
}

export async function deleteRule(id: number) {
  return adminFetch(`/v1/admin/delivery-rules/${id}`, { method: 'DELETE' })
}

export async function getSyncSettings() {
  return (await adminFetch('/v1/admin/sync-settings')) as SyncSettings
}

export async function putSyncSettings(syncInterval: string) {
  return (await adminFetch('/v1/admin/sync-settings', {
    method: 'PUT',
    body: JSON.stringify({ sync_interval: syncInterval.trim() }),
  })) as SyncSettings
}

/** Queue a pCloud sync as a background job; returns the created (running) job. */
export async function triggerSyncNow() {
  return (await adminFetch('/v1/admin/sync/trigger-now', { method: 'POST' })) as Job
}

/** Most recent background jobs (send-test / scheduled send / sync), newest first. */
export async function listJobs() {
  return (await adminFetch('/v1/admin/jobs')) as Job[]
}

/** Sync discovery events (new albums / new files), newest first. */
export async function listSyncEvents(p: { offset?: number; limit?: number } = {}) {
  const sp = new URLSearchParams()
  sp.set('offset', String(p.offset ?? 0))
  sp.set('limit', String(p.limit ?? 50))
  return (await adminFetch(`/v1/admin/sync-events?${sp}`)) as Page<SyncEvent>
}

/** An album's first few files for the expanded row, cover first. Separate from
 *  listImages because these carry *preview* URLs — permanent public thumbnails,
 *  not the server-bound download links the Images table asks for. */
export async function listAlbumMedia(albumId: number, limit = 6) {
  return (await adminFetch(`/v1/admin/albums/${albumId}/media?limit=${limit}`)) as Image[]
}

/** Each annotation kind's progress. */
export async function listAnnotationKinds() {
  return (await adminFetch('/v1/admin/annotations')) as { items: AnnotationKindStatus[]; max_attempts: number }
}

/** Have a kind's workers go over its failed files again, or every file. */
export async function resetAnnotations(kind: string, scope: 'failed' | 'all') {
  return (await adminFetch(`/v1/admin/annotations/${encodeURIComponent(kind)}/reset`, {
    method: 'POST',
    body: JSON.stringify({ scope }),
  })) as { reset: number }
}

/** An album's sidecar files, content included. */
export async function listAlbumFiles(albumId: number) {
  return (await adminFetch(`/v1/admin/albums/${albumId}/files`)) as AlbumFile[]
}

/** The images one activity event was about, resolved from the names it recorded. */
export async function listSyncEventMedia(eventId: number) {
  return (await adminFetch(`/v1/admin/sync-events/${eventId}/media`)) as Image[]
}

/** Whether the run-reporting endpoint has a credential in force. The key itself
 *  is never returned — it can be replaced, not read back. */
export async function getIngestKeyStatus() {
  return (await adminFetch('/v1/admin/ingest-key')) as { configured: boolean }
}

/** Replace the ingest credential. An empty string clears it back to the env value. */
export async function putIngestKey(key: string) {
  return (await adminFetch('/v1/admin/ingest-key', {
    method: 'PUT',
    body: JSON.stringify({ ingest_api_key: key }),
  })) as { configured: boolean }
}

export type TaskRunListParams = {
  offset?: number
  limit?: number
  /** Exact source match; empty for any. */
  source?: string
  /** running | succeeded | failed; empty for any. */
  status?: string
}

/** The durable run log behind the System log page. */
export async function listTaskRuns(p: TaskRunListParams = {}) {
  const sp = new URLSearchParams()
  sp.set('offset', String(p.offset ?? 0))
  sp.set('limit', String(p.limit ?? 50))
  const source = p.source?.trim()
  if (source) sp.set('source', source)
  const status = p.status?.trim()
  if (status) sp.set('status', status)
  return (await adminFetch(`/v1/admin/task-runs?${sp}`)) as Page<TaskRun>
}

/** Distinct sources that have reported runs, for the page's filter. */
export async function listTaskRunSources() {
  return (await adminFetch('/v1/admin/task-runs/sources')) as string[]
}

/** Runtime status + counters for the overview dashboard. */
export async function getSystemStatus() {
  return (await adminFetch('/v1/admin/system/status')) as SystemStatus
}

/** App-wide message presentation defaults (the bottom style layer). */
export async function putMessageDefaults(style: MessageStyle) {
  return (await adminFetch('/v1/admin/message-defaults', {
    method: 'PUT',
    body: JSON.stringify({ message_style: style }),
  })) as SyncSettings
}

/**
 * Queue a preview of one delivery rule, styled exactly as that rule would style
 * it. Works for event rules too, which otherwise only fire from a sync.
 */
export async function testRule(id: number, albumId?: number) {
  return (await adminFetch(`/v1/admin/delivery-rules/${id}/test`, {
    method: 'POST',
    body: JSON.stringify({ album_id: albumId ?? 0 }),
  })) as Job
}

/**
 * Queue a pass that posts every album a catalog rule's forum has no post for
 * yet, oldest first and without notifications. The job's result counts what
 * it posted; a second pass picks up wherever the first one stopped.
 */
export async function backfillCatalog(id: number) {
  return (await adminFetch(`/v1/admin/delivery-rules/${id}/catalog-backfill`, { method: 'POST' })) as Job
}

/** Library, folder and per-day numbers for the Stats page. `tz` decides where
 *  a day starts; the bot rejects a zone it does not know with a 400. */
export async function getStats(days: number, tz: string) {
  const sp = new URLSearchParams({ days: String(days), tz })
  return (await adminFetch(`/v1/admin/stats?${sp}`)) as Stats
}

/** Everything the Overview page shows, in one request. `tz` decides where
 *  "today" ends; the bot rejects a zone it does not know with a 400. */
export async function getOverview(tz: string) {
  return (await adminFetch(`/v1/admin/overview?${new URLSearchParams({ tz })}`)) as Overview
}

export type AuditLogListParams = {
  offset?: number
  limit?: number
  /** Exact action, e.g. rule.update; empty for any. */
  action?: string
  /** Exact target type, e.g. delivery_rule; empty for any. */
  targetType?: string
}

/** Who did what through the admin API, newest first. */
export async function listAuditLogs(p: AuditLogListParams = {}) {
  const sp = new URLSearchParams()
  sp.set('offset', String(p.offset ?? 0))
  sp.set('limit', String(p.limit ?? 50))
  if (p.action?.trim()) sp.set('action', p.action.trim())
  if (p.targetType?.trim()) sp.set('target_type', p.targetType.trim())
  return (await adminFetch(`/v1/admin/audit-logs?${sp}`)) as Page<AuditLog>
}

/** Every action the log has recorded, for the page's filter. */
export async function listAuditActions() {
  return ((await adminFetch('/v1/admin/audit-logs/actions')) as { actions: string[] }).actions ?? []
}

export async function getAlertSettings() {
  return (await adminFetch('/v1/admin/alert-settings')) as AlertSettings
}

/** An empty channel falls back to DISCORD_ALERT_CHANNEL_ID. */
export async function putAlertSettings(input: { enabled: boolean; channel_id: string }) {
  return (await adminFetch('/v1/admin/alert-settings', {
    method: 'PUT',
    body: JSON.stringify({ enabled: input.enabled, channel_id: input.channel_id.trim() }),
  })) as AlertSettings
}

/** Runtime options: settings kept as one JSON document on the bot. */
export async function getOptions() {
  return (await adminFetch('/v1/admin/options')) as AppOptions
}

/** Merge the given option fields; the ones left out keep their value. */
export async function patchOptions(patch: Partial<AppOptions>) {
  return (await adminFetch('/v1/admin/options', { method: 'PATCH', body: JSON.stringify(patch) })) as AppOptions
}

/** Every per-client API key, revoked ones included, and the scopes on offer. */
export async function listAPIKeys() {
  return (await adminFetch('/v1/admin/api-keys')) as { items: APIKey[]; scopes: APIScopeSpec[] }
}

/** Make a key. The answer carries its secret, the one time it is sent. */
export async function createAPIKey(name: string, scopes: string[]) {
  return (await adminFetch('/v1/admin/api-keys', {
    method: 'POST',
    body: JSON.stringify({ name, scopes }),
  })) as { key: APIKey; secret: string }
}

/** Disable a key at once. */
export async function revokeAPIKey(id: number) {
  await adminFetch(`/v1/admin/api-keys/${id}`, { method: 'DELETE' })
}

/** Every webhook, and the event types one can subscribe to. */
export async function listWebhooks() {
  return (await adminFetch('/v1/admin/webhooks')) as { items: Webhook[]; event_types: EventTypeSpec[] }
}

/** Make a webhook. The answer carries its signing secret, the one time it is sent. */
export async function createWebhook(input: WebhookWrite) {
  return (await adminFetch('/v1/admin/webhooks', {
    method: 'POST',
    body: JSON.stringify(input),
  })) as { webhook: Webhook; secret: string }
}

/** Change a webhook. With rotate_secret the answer carries the new secret. */
export async function updateWebhook(id: number, input: WebhookWrite) {
  return (await adminFetch(`/v1/admin/webhooks/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })) as { webhook: Webhook; secret?: string }
}

export async function deleteWebhook(id: number) {
  await adminFetch(`/v1/admin/webhooks/${id}`, { method: 'DELETE' })
}

/** Send a signed ping now. It throws with the receiver's answer when that was not a 2xx. */
export async function testWebhook(id: number) {
  return (await adminFetch(`/v1/admin/webhooks/${id}/test`, { method: 'POST' })) as { status: number }
}

/** Every custom Discord command, and how many may be added. */
export async function listCustomCommands() {
  return (await adminFetch('/v1/admin/custom-commands')) as { items: CustomCommand[]; max: number }
}

/** Add a command. The answer carries its signing secret, the one time it is sent. */
export async function createCustomCommand(input: CustomCommandWrite) {
  return (await adminFetch('/v1/admin/custom-commands', {
    method: 'POST',
    body: JSON.stringify(input),
  })) as { command: CustomCommand; secret: string }
}

/** Change a command. With rotate_secret the answer carries the new secret. */
export async function updateCustomCommand(id: number, input: CustomCommandWrite) {
  return (await adminFetch(`/v1/admin/custom-commands/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  })) as { command: CustomCommand; secret?: string }
}

export async function deleteCustomCommand(id: number) {
  await adminFetch(`/v1/admin/custom-commands/${id}`, { method: 'DELETE' })
}

/** Call a command now, as the dashboard. It throws with the service's error when the call failed. */
export async function testCustomCommand(id: number) {
  return (await adminFetch(`/v1/admin/custom-commands/${id}/test`, { method: 'POST' })) as {
    status: number
    content: string
  }
}

/** Post a test alert now. A 400 carries the reason it could not. */
export async function sendTestAlert() {
  return (await adminFetch('/v1/admin/alert-settings/test', { method: 'POST' })) as { sent: boolean; channel_id: string }
}

/** How far the OCR reader has got through the library, with its latest run. */
export async function getImageTextStatus() {
  return (await adminFetch('/v1/admin/image-text/status')) as ImageTextStatus
}

/** Have the reader go over pictures again. Their text is dropped now and read
 *  back on its next passes; text corrected by hand is never touched. */
export async function resetImageText(scope: ImageTextResetScope) {
  return (await adminFetch('/v1/admin/image-text/reset', {
    method: 'POST',
    body: JSON.stringify({ scope }),
  })) as { reset: number }
}

/** Have the reader go over these pictures again. Text a person corrected is kept. */
export async function resetImageTextFor(imageIds: number[]) {
  return (await adminFetch('/v1/admin/image-text/reset', {
    method: 'POST',
    body: JSON.stringify({ image_ids: imageIds }),
  })) as { reset: number }
}

/** One picture's text, or null when none is recorded yet: the bot answers a
 *  picture the reader has not got to with the same JSON 404 as an unknown one.
 *  A plain 404 (a bot without the endpoint) still throws, as unsupported. */
export async function getImageText(imageId: number): Promise<ImageText | null> {
  try {
    return (await adminFetch(`/v1/admin/images/${imageId}/text`)) as ImageText
  } catch (e) {
    if (e instanceof ApiError && e.status === 404 && !e.unsupported) return null
    throw e
  }
}

/** Replace a picture's text with a correction. The bot trims it, caps it at
 *  IMAGE_TEXT_MAX_BYTES, and marks it edited so the reader leaves it alone. */
export async function correctImageText(imageId: number, text: string) {
  return (await adminFetch(`/v1/admin/images/${imageId}/text`, {
    method: 'PATCH',
    body: JSON.stringify({ text }),
  })) as ImageText
}

/** The longest correction the bot accepts, in UTF-8 bytes. */
export const IMAGE_TEXT_MAX_BYTES = 20000

/** How many times the reader tries a failing picture before giving up on it. */
export const IMAGE_TEXT_MAX_ATTEMPTS = 3

/** The pages of other services the bot shows in the dashboard (EXT_PAGES). */
export async function listExtPages() {
  return (await adminFetch('/v1/admin/ext')) as { pages: ExtPage[] }
}

/** A one-minute address that opens an external page: the frame cannot send
 *  the admin key, so the bot trades this ticket for a cookie of its own.
 *  `path`, relative to the page, is where it opens (an album, say). */
export async function extPageTicket(name: string, path = '') {
  return (await adminFetch(`/v1/admin/ext/${encodeURIComponent(name)}/ticket`, {
    method: 'POST',
    body: path ? JSON.stringify({ path }) : undefined,
  })) as { url: string; expires_in: number }
}

/** Which external pages view which albums: album id → page names, for the
 *  albums any page views. */
export async function listExtAlbumPages() {
  return (await adminFetch('/v1/admin/ext/albums')) as { albums: Record<string, string[]> }
}
