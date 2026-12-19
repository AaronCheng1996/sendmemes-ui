import type { SyncEventType } from '../types/admin'

// How each sync event type is labelled and coloured. Additions use the two
// existing badge colours; removals borrow the danger palette, renames and
// replacements the accent one.
const EVENT_STYLES: Record<SyncEventType, { label: string; cls: string }> = {
  album_created: { label: 'New album', cls: 'eventCreated' },
  files_added: { label: 'New files', cls: 'eventAdded' },
  album_renamed: { label: 'Renamed', cls: 'eventRenamed' },
  album_missing: { label: 'Folder removed', cls: 'eventRemoved' },
  files_removed: { label: 'Files removed', cls: 'eventRemoved' },
  files_replaced: { label: 'Files replaced', cls: 'eventRenamed' },
}

const FALLBACK_STYLE = { label: 'Changed', cls: 'eventAdded' }

/** The badge label and class for a sync event type, with a fallback for one
 *  this build does not know yet. */
export function eventStyle(t: SyncEventType) {
  return EVENT_STYLES[t] ?? FALLBACK_STYLE
}
