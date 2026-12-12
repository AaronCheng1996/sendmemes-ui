/** One entry of the main navigation. A group lists its pages in `children`;
 *  its own link goes to the first of them. Icons are 20×20 SVG bodies. */
export type NavEntry = {
  to: string
  label: string
  icon: string
  children?: { to: string; label: string }[]
}

const stroke = 'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"'

export const NAV: NavEntry[] = [
  {
    to: '/',
    label: 'Overview',
    icon: '<path d="M3 3h6v6H3zM11 3h6v4h-6zM11 9h6v8h-6zM3 11h6v6H3z" />',
  },
  {
    // Images lives under Albums: it is the same library seen a level down.
    to: '/albums',
    label: 'Albums',
    icon: '<path d="M3 4h14v10H3zm2 8l3-4 2.5 3L13 8l2 3v1H5z" /><circle cx="7" cy="7" r="1.4" />',
    children: [
      { to: '/albums', label: 'Albums' },
      { to: '/images', label: 'Images' },
    ],
  },
  {
    to: '/schedule',
    label: 'Schedule',
    icon: `<path d="M4 4h12v13H4zm0 4h12" ${stroke} /><path d="M7 2v3M13 2v3" ${stroke} /><circle cx="8" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" />`,
  },
  {
    to: '/stats',
    label: 'Stats',
    icon: `<path d="M3 17h14" ${stroke} /><path d="M5 14V9M9 14V4M13 14v-6M17 14v-3" ${stroke} stroke-width="2.2" />`,
  },
  {
    // Everything that writes a history: the run log (task_runs), what syncs
    // changed (sync_events) and who did what (admin_audit_logs).
    to: '/logs',
    label: 'Logs',
    icon: `<path d="M4 3h9l3 3v11H4z" ${stroke} /><path d="M7 9h6M7 12h6M7 6h3" ${stroke} />`,
    children: [
      { to: '/logs', label: 'Runs' },
      { to: '/activity', label: 'Activity' },
      { to: '/audit', label: 'Audit log' },
    ],
  },
  {
    to: '/settings',
    label: 'Settings',
    icon: `<circle cx="10" cy="10" r="2.6" ${stroke} /><path d="M10 2.4v2M10 15.6v2M17.6 10h-2M4.4 10h-2M15.4 4.6l-1.4 1.4M6 14l-1.4 1.4M15.4 15.4L14 14M6 6L4.6 4.6" ${stroke} />`,
  },
]
