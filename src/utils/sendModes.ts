import { useMeta } from '../composables/useMeta'
import type { AlbumSendMode } from '../types/admin'

/** Every send mode the bot knows, in the order it offers them. */
export function sendModes(): AlbumSendMode[] {
  return useMeta().value.send_modes.map((m) => m.mode)
}

/** What a mode posts, in a line; '' for a mode the bot did not describe. */
export function sendModeHelp(mode: string): string {
  return useMeta().value.send_modes.find((m) => m.mode === mode)?.help ?? ''
}

/** Whether a mode posts only videos, so an album without one has nothing to post. */
export function needsVideo(mode: string): boolean {
  return useMeta().value.send_modes.find((m) => m.mode === mode)?.needs_video ?? false
}

/** A scheduled rule's post format: one mode for every album it draws, or ''
 *  to let each album post in its own mode. */
export type RuleSendMode = AlbumSendMode | ''

/** How a rule's post format reads in a list. */
export function ruleSendModeLabel(mode?: RuleSendMode): string {
  return mode ? mode : 'Each album’s own'
}
