export function bytes(n?: number): string {
  if (!n) return ''
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  const mb = n / (1024 * 1024)
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}

export function ago(iso?: string): string {
  if (!iso) return ''
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  return new Date(iso).toLocaleDateString()
}

/** An album counts as new for three days after its content last changed. */
export function isNew(iso?: string): boolean {
  return !!iso && Date.now() - new Date(iso).getTime() < 3 * 86_400_000
}

export function isGif(name: string): boolean {
  return /\.gif$/i.test(name)
}

export function isComic(mode: string): boolean {
  return mode === 'Order'
}
