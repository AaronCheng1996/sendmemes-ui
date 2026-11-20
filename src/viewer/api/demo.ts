import type { AlbumQuery, Page, ViewerAlbum, ViewerAlbumDetail, ViewerApi, ViewerMedia } from './types'

/*
 * A fake server for the demo build (`vite build --mode demo`): generated
 * albums of generated SVG "memes", so the viewer can be tried on a phone
 * without a bot, a database or a media library. Deterministic, so a reload
 * shows the same library.
 */

function mulberry32(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const rand = mulberry32(20261121)
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rand() * xs.length)]!

const GRADIENTS = [
  ['#ff9a8b', '#ff6a88'],
  ['#8ec5fc', '#e0c3fc'],
  ['#f6d365', '#fda085'],
  ['#84fab0', '#8fd3f4'],
  ['#a18cd1', '#fbc2eb'],
  ['#fccb90', '#d57eeb'],
  ['#43e97b', '#38f9d7'],
  ['#fa709a', '#fee140'],
  ['#30cfd0', '#330867'],
  ['#5ee7df', '#b490ca'],
  ['#c471f5', '#fa71cd'],
  ['#48c6ef', '#6f86d6'],
] as const

const EMOJI = ['🐱', '🐸', '🐶', '🦆', '🐧', '🦝', '🐹', '🦊', '🐼', '🤖', '👽', '🍕', '🌮', '🚀', '💀', '🗿', '🧠', '☕', '🔥', '🫠']

const CAPTIONS: ReadonlyArray<readonly [string, string]> = [
  ['WHEN THE BUILD', 'PASSES FIRST TRY'],
  ['ME AT 3 AM', 'ONE MORE EPISODE'],
  ['NOBODY:', 'ABSOLUTELY NOBODY:'],
  ['MONDAY', 'AGAIN??'],
  ['IT WORKS', "DON'T TOUCH IT"],
  ['我只是', '想下班'],
  ['WHEN SOMEONE SAYS', 'QUICK QUESTION'],
  ['CERTIFIED', 'CLASSIC'],
  ['ME EXPLAINING', 'MY MEME FOLDER'],
  ['今天也是', '努力的一天'],
  ['TRUST ME', "I'M AN ENGINEER"],
  ['WEEKEND', 'LOADING...'],
]

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function svgUri(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function memeSvg(w: number, h: number, seed: number, opts: { animated?: boolean; label?: string } = {}): string {
  const [a, b] = GRADIENTS[seed % GRADIENTS.length]!
  const emoji = EMOJI[(seed * 7) % EMOJI.length]!
  const [top, bottom] = CAPTIONS[(seed * 5) % CAPTIONS.length]!
  const fs = Math.round(w / 11)
  const text = (y: number, s: string) =>
    `<text x="50%" y="${y}" text-anchor="middle" font-family="Impact, 'Arial Black', sans-serif" font-weight="900" font-size="${fs}" fill="#fff" stroke="#000" stroke-width="${fs / 9}" paint-order="stroke">${esc(s)}</text>`
  const spin = opts.animated
    ? `<animateTransform attributeName="transform" type="rotate" values="-12 ${w / 2} ${h / 2};12 ${w / 2} ${h / 2};-12 ${w / 2} ${h / 2}" dur="1.2s" repeatCount="indefinite"/>`
    : ''
  return svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/>` +
      `<g><text x="50%" y="${h / 2 + w / 8}" text-anchor="middle" font-size="${w / 2.6}">${emoji}</text>${spin}</g>` +
      text(fs * 1.25, top) +
      text(h - fs * 0.45, bottom) +
      (opts.label
        ? `<text x="50%" y="${h / 2 + w / 3.2}" text-anchor="middle" font-family="sans-serif" font-size="${w / 22}" fill="rgba(0,0,0,.55)">${esc(opts.label)}</text>`
        : '') +
      `</svg>`,
  )
}

function comicPageSvg(w: number, h: number, page: number, seed: number): string {
  const [a, b] = GRADIENTS[seed % GRADIENTS.length]!
  const panels: string[] = []
  const rows = 3
  const gap = 24
  const ph = (h - gap * (rows + 1)) / rows
  for (let r = 0; r < rows; r++) {
    const split = (page + r) % 2 === 0
    const y = gap + r * (ph + gap)
    const cols = split ? 2 : 1
    const pw = (w - gap * (cols + 1)) / cols
    for (let c = 0; c < cols; c++) {
      const x = gap + c * (pw + gap)
      const e = EMOJI[(seed + page * 3 + r * 2 + c) % EMOJI.length]!
      panels.push(
        `<rect x="${x}" y="${y}" width="${pw}" height="${ph}" rx="6" fill="${(r + c) % 2 ? a : b}" stroke="#111" stroke-width="5"/>` +
          `<text x="${x + pw / 2}" y="${y + ph / 2 + ph / 7}" text-anchor="middle" font-size="${ph / 2.4}">${e}</text>`,
      )
    }
  }
  return svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<rect width="100%" height="100%" fill="#fbf7ef"/>${panels.join('')}` +
      `<text x="${w - gap}" y="${h - 6}" text-anchor="end" font-family="sans-serif" font-size="18" fill="#555">${page}</text></svg>`,
  )
}

function videoPosterSvg(w: number, h: number, seed: number): string {
  const [a, b] = GRADIENTS[(seed + 3) % GRADIENTS.length]!
  return svgUri(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
      `<defs><linearGradient id="g" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` +
      `<rect width="100%" height="100%" fill="url(#g)"/>` +
      `<text x="50%" y="${h / 2 + w / 10}" text-anchor="middle" font-size="${w / 3.4}">${EMOJI[seed % EMOJI.length]}</text></svg>`,
  )
}

interface DemoAlbum extends ViewerAlbum {
  media: ViewerMedia[]
}

const ALBUM_NAMES = [
  'Cat Reactions',
  'Monday Mood',
  '打工人日常',
  'Programmer Humor',
  'Reaction GIFs',
  'Comic: The Office Plant',
  'Doge Collection',
  'Wholesome',
  '迷因精選 2026',
  'Surreal Hours',
  'Short Clips',
  'Frog Week',
  'Shiba Daily',
  'Gaming Fails',
  'Space Memes',
  'Food Crimes',
  'Comic: Moon Bakery',
  'Dad Jokes',
  'Crawler · Sketchbook',
  '貓貓',
  'Anime Reactions',
  'Low Battery',
  'Deep Fried',
  'History Memes',
] as const

const SHAPES = [
  [800, 800],
  [800, 1000],
  [1000, 700],
  [720, 1280],
] as const

let nextMediaId = 1

function buildAlbum(name: string, idx: number): DemoAlbum {
  const id = idx + 1
  const comic = name.startsWith('Comic:')
  const gifs = name === 'Reaction GIFs'
  const clips = name === 'Short Clips'
  const count = comic ? 14 + Math.floor(rand() * 10) : 6 + Math.floor(rand() * 48)
  const media: ViewerMedia[] = []
  for (let i = 0; i < count; i++) {
    const mid = nextMediaId++
    const seed = id * 31 + i
    const isVideo = clips ? i % 3 !== 2 : rand() < 0.06
    if (comic) {
      const uri = comicPageSvg(800, 1200, i + 1, id)
      media.push({ id: mid, kind: 'image', name: `${String(i + 1).padStart(3, '0')}.png`, size: 380_000, thumb_url: uri, url: uri, is_cover: i === 0 })
    } else if (isVideo) {
      const uri = videoPosterSvg(720, 1280, seed)
      media.push({ id: mid, kind: 'video', name: `clip_${i + 1}.mp4`, size: Math.round(2e6 + rand() * 4e7), thumb_url: uri, url: '' })
    } else {
      const [w, h] = pick(SHAPES)
      const animated = gifs || rand() < 0.08
      const uri = memeSvg(w, h, seed, { animated })
      media.push({
        id: mid,
        kind: 'image',
        name: animated ? `reaction_${i + 1}.gif` : `meme_${i + 1}.jpg`,
        size: Math.round(8e4 + rand() * 3e6),
        thumb_url: uri,
        url: uri,
        is_cover: i === 0,
      })
    }
  }
  const daysAgo = idx < 3 ? rand() * 2 : rand() * 40
  return {
    id,
    name,
    path: name.startsWith('Crawler') ? `Crawler/${name.split(' · ')[1]}` : `Memes/${name}`,
    mode: comic ? 'Order' : clips ? 'Video' : 'Random',
    media_count: media.length,
    likes: Math.floor(rand() * 40),
    updated_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    cover_url: media.find((m) => m.kind === 'image')?.thumb_url ?? media[0]?.thumb_url,
    media,
  }
}

const ALBUMS: DemoAlbum[] = ALBUM_NAMES.map(buildAlbum)

const delay = <T>(v: T, ms = 220): Promise<T> => new Promise((r) => setTimeout(() => r(v), ms))

function card(a: DemoAlbum): ViewerAlbum {
  const { media: _media, ...rest } = a
  void _media
  return rest
}

export const demoApi: ViewerApi = {
  listAlbums(q: AlbumQuery) {
    let list = ALBUMS.slice()
    if (q.ids?.length) list = list.filter((a) => q.ids!.includes(a.id))
    if (q.q) {
      const needle = q.q.toLowerCase()
      list = list.filter((a) => a.name.toLowerCase().includes(needle))
    }
    const by: Record<string, (x: DemoAlbum, y: DemoAlbum) => number> = {
      recent: (x, y) => (y.updated_at ?? '').localeCompare(x.updated_at ?? ''),
      popular: (x, y) => y.likes - x.likes,
      name: (x, y) => x.name.localeCompare(y.name),
      size: (x, y) => y.media_count - x.media_count,
    }
    list.sort(by[q.sort ?? 'recent'] ?? by.recent)
    const offset = q.offset ?? 0
    const limit = q.limit ?? 30
    const page: Page<ViewerAlbum> = { items: list.slice(offset, offset + limit).map(card), total: list.length, offset, limit }
    return delay(page)
  },

  getAlbum(id: number) {
    const a = ALBUMS.find((x) => x.id === id)
    if (!a) return Promise.reject(new Error('Album not found'))
    const detail: ViewerAlbumDetail = { ...card(a), media: a.media }
    return delay(detail)
  },

  randomAlbum() {
    return delay(pick(ALBUMS).id, 120)
  },

  feed(limit: number) {
    const items: ViewerMedia[] = []
    for (let i = 0; i < limit; i++) {
      const a = pick(ALBUMS)
      const m = pick(a.media)
      items.push({ ...m, album_id: a.id, album_name: a.name })
    }
    return delay(items)
  },

  like(id: number) {
    const a = ALBUMS.find((x) => x.id === id)
    if (a) a.likes++
    return delay(undefined, 80)
  },
}
