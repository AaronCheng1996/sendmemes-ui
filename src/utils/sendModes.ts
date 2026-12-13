import type { AlbumSendMode } from '../types/admin'

/** Every send mode, in the order the dashboard offers them. */
export const SEND_MODES: AlbumSendMode[] = ['Random', 'Single', 'Order', 'Video', 'Custom']

/** What each mode posts, in a line. */
export const SEND_MODE_HELP: Readonly<Record<string, string>> = {
  Random: 'A random handful of the album per send',
  Single: 'One file per send',
  Order: 'The album in order, a batch per send',
  Video: 'Only the album’s videos',
  Custom: 'The album’s own send settings',
}

/** A scheduled rule's post format: one mode for every album it draws, or ''
 *  to let each album post in its own mode. */
export type RuleSendMode = AlbumSendMode | ''

/** How a rule's post format reads in a list. */
export function ruleSendModeLabel(mode?: RuleSendMode): string {
  return mode ? mode : 'Each album’s own'
}
