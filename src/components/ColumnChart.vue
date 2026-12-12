<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { formatCompact, formatInt } from '../utils/format'

/**
 * Columns over time, optionally stacked. Plain SVG drawn at the container's
 * pixel width (a ResizeObserver keeps it in step), so text never scales with
 * the chart. One tab stop: arrow keys walk the columns and show the same
 * tooltip hover does, and every value is also in the "Show as table" twin.
 */
export type ChartSeries = {
  key: string
  label: string
  /** Colour class from style.css: series-1, series-2, series-critical. */
  cls: string
  values: number[]
}

const props = withDefaults(
  defineProps<{
    /** One per column, e.g. YYYY-MM-DD. */
    labels: string[]
    /** Stacked bottom-up in this order. */
    series: ChartSeries[]
    /** Plot height in px, axis band excluded. */
    height?: number
    /** Accessible name; also the table caption. */
    title: string
    /** Formats a column label for ticks and the tooltip. */
    format?: (label: string) => string
    /** No y-axis labels, no table toggle: the overview's mini chart. */
    compact?: boolean
  }>(),
  { height: 160, format: (l: string) => l, compact: false },
)

const root = ref<HTMLElement | null>(null)
const width = ref(600)
let ro: ResizeObserver | null = null

onMounted(() => {
  if (!root.value) return
  width.value = root.value.clientWidth || 600
  ro = new ResizeObserver((entries) => {
    const w = Math.round(entries[0]?.contentRect.width ?? 0)
    if (w > 0) width.value = w
  })
  ro.observe(root.value)
})
onBeforeUnmount(() => ro?.disconnect())

const PAD_TOP = 8
const AXIS_H = 20
const GAP = 2
const RADIUS = 4
const MAX_BAR = 24

const padLeft = computed(() => (props.compact ? 0 : 34))
const plotW = computed(() => Math.max(10, width.value - padLeft.value))
const svgH = computed(() => props.height + PAD_TOP + AXIS_H)
const n = computed(() => props.labels.length)

const totals = computed(() => props.labels.map((_, i) => props.series.reduce((s, se) => s + (se.values[i] || 0), 0)))
const rawMax = computed(() => Math.max(0, ...totals.value))

/** A round axis top: 1, 2, 2.5 or 5 times a power of ten. */
const niceMax = computed(() => {
  const m = rawMax.value
  if (m <= 0) return 4
  const pow = 10 ** Math.floor(Math.log10(m))
  for (const f of [1, 2, 2.5, 5, 10]) {
    if (f * pow >= m) return f * pow < 4 ? Math.max(4, Math.ceil(m)) : f * pow
  }
  return m
})

const yTicks = computed(() => {
  const top = niceMax.value
  const steps = 4
  return Array.from({ length: steps + 1 }, (_, i) => (top / steps) * i).filter((v) => Number.isInteger(v) || top < 4)
})

function y(v: number) {
  return PAD_TOP + props.height - (v / niceMax.value) * props.height
}

const band = computed(() => plotW.value / Math.max(1, n.value))
const barW = computed(() => {
  const b = band.value
  if (b <= 3) return Math.max(1, b - 0.5)
  return Math.min(MAX_BAR, Math.max(1, b * 0.7, b - GAP * 3))
})
const rounded = computed(() => barW.value >= 6)

function colX(i: number) {
  return padLeft.value + band.value * i + (band.value - barW.value) / 2
}

/** Path for a column segment: square at the bottom, 4px round on top when it
 *  is the stack's top and wide and tall enough to take it. */
function segPath(x: number, top: number, bottom: number, w: number, roundTop: boolean) {
  const h = bottom - top
  if (h <= 0) return ''
  const r = roundTop && rounded.value ? Math.min(RADIUS, h, w / 2) : 0
  if (!r) return `M${x},${bottom}V${top}H${x + w}V${bottom}Z`
  return `M${x},${bottom}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${bottom}Z`
}

type Seg = { key: string; cls: string; d: string }

const columns = computed(() =>
  props.labels.map((label, i) => {
    const segs: Seg[] = []
    let acc = 0
    const nonZero = props.series.filter((s) => (s.values[i] || 0) > 0)
    const lastKey = nonZero[nonZero.length - 1]?.key
    let first = true
    for (const s of props.series) {
      const v = s.values[i] || 0
      if (v <= 0) continue
      const bottom = y(acc) - (first ? 0 : GAP)
      acc += v
      const top = y(acc)
      // A sliver under the gap would vanish; keep at least one pixel of it.
      const d = segPath(colX(i), Math.min(top, bottom - 1), bottom, barW.value, s.key === lastKey)
      segs.push({ key: s.key, cls: s.cls, d })
      first = false
    }
    return { label, i, segs, total: totals.value[i] }
  }),
)

/** Evenly spaced x labels that do not collide. */
const xTicks = computed(() => {
  const maxTicks = Math.max(2, Math.floor(plotW.value / 74))
  const step = Math.max(1, Math.ceil(n.value / maxTicks))
  const out: { i: number; text: string }[] = []
  for (let i = n.value - 1; i >= 0; i -= step) out.unshift({ i, text: props.format(props.labels[i]) })
  return out
})

// ----------------------------------------------------------- interaction --

const active = ref<number | null>(null)

const tooltip = computed(() => {
  const i = active.value
  if (i === null || i < 0 || i >= n.value) return null
  const cx = colX(i) + barW.value / 2
  const left = Math.min(Math.max(cx, 70), width.value - 70)
  const top = Math.max(0, y(totals.value[i]) - 8)
  return {
    style: { left: `${left}px`, top: `${top}px`, transform: 'translate(-50%, -100%)' },
    title: props.format(props.labels[i]),
    rows: props.series.map((s) => ({ key: s.key, label: s.label, cls: s.cls, value: s.values[i] || 0 })),
    total: totals.value[i],
  }
})

function onKey(e: KeyboardEvent) {
  if (!n.value) return
  if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
    e.preventDefault()
    const cur = active.value ?? (e.key === 'ArrowRight' ? -1 : n.value)
    active.value = Math.min(n.value - 1, Math.max(0, cur + (e.key === 'ArrowRight' ? 1 : -1)))
  } else if (e.key === 'Home') {
    active.value = 0
  } else if (e.key === 'End') {
    active.value = n.value - 1
  } else if (e.key === 'Escape') {
    active.value = null
  }
}

function onPointer(e: PointerEvent) {
  const rect = (e.currentTarget as SVGElement).getBoundingClientRect()
  const x = e.clientX - rect.left - padLeft.value
  const i = Math.floor(x / band.value)
  active.value = i >= 0 && i < n.value ? i : null
}

const summary = computed(() => {
  const sums = props.series.map((s) => `${formatInt(s.values.reduce((a, b) => a + b, 0))} ${s.label.toLowerCase()}`)
  return `${props.title}: ${sums.join(', ')} over ${n.value} days. Use the arrow keys to read each day.`
})
</script>

<template>
  <div ref="root" class="chart">
    <ul v-if="series.length > 1" class="chartLegend">
      <li v-for="s in series" :key="s.key"><span class="legendSwatch" :class="s.cls" aria-hidden="true"></span>{{ s.label }}</li>
    </ul>
    <div class="chartPlot">
      <svg
        :viewBox="`0 0 ${width} ${svgH}`"
        :height="svgH"
        role="img"
        tabindex="0"
        :aria-label="summary"
        @pointermove="onPointer"
        @pointerleave="active = null"
        @keydown="onKey"
        @blur="active = null"
      >
        <g class="chartGrid">
          <line v-for="t in yTicks.slice(1)" :key="t" :x1="padLeft" :x2="width" :y1="y(t)" :y2="y(t)" />
        </g>
        <g v-if="!compact">
          <text v-for="t in yTicks" :key="t" class="chartTick" :x="padLeft - 6" :y="y(t) + 3" text-anchor="end">{{ formatCompact(t) }}</text>
        </g>

        <g v-for="c in columns" :key="c.i" class="chartCol">
          <rect class="chartHit" :x="padLeft + band * c.i" :y="PAD_TOP" :width="band" :height="height" :fill-opacity="active === c.i ? 1 : 0" :class="{ chartHitOn: active === c.i }" />
          <path v-for="s in c.segs" :key="s.key" :class="s.cls" :d="s.d" />
        </g>

        <g class="chartAxis">
          <line :x1="padLeft" :x2="width" :y1="PAD_TOP + height + 0.5" :y2="PAD_TOP + height + 0.5" />
        </g>
        <text
          v-for="t in xTicks"
          :key="t.i"
          class="chartTick"
          :x="colX(t.i) + barW / 2"
          :y="PAD_TOP + height + 15"
          :text-anchor="t.i === n - 1 ? 'end' : t.i === 0 ? 'start' : 'middle'"
        >{{ t.text }}</text>
      </svg>

      <div v-if="tooltip" class="chartTooltip" :style="tooltip.style" aria-hidden="true">
        <p class="chartTooltipTitle">{{ tooltip.title }}</p>
        <div v-for="r in tooltip.rows" :key="r.key" class="chartTooltipRow">
          <span class="lineKey" :class="r.cls"></span><strong>{{ formatInt(r.value) }}</strong> {{ r.label }}
        </div>
        <div v-if="tooltip.rows.length > 1" class="chartTooltipRow"><span class="lineKey"></span><strong>{{ formatInt(tooltip.total) }}</strong> total</div>
      </div>
    </div>

    <details v-if="!compact" class="tableToggle">
      <summary>Show as table</summary>
      <div class="tableScroll">
        <table>
          <caption class="srOnly">{{ title }}</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th v-for="s in series" :key="s.key" scope="col" class="num">{{ s.label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in [...columns].reverse()" :key="c.i">
              <td>{{ format(c.label) }}</td>
              <td v-for="s in series" :key="s.key" class="num">{{ formatInt(s.values[c.i] || 0) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </div>
</template>

<style scoped>
/* The tooltip is placed in SVG coordinates, so it is positioned against the
   plot alone, not the legend above it. */
.chartPlot {
  position: relative;
}

.chartHitOn {
  fill: var(--row-hover);
}

svg:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
  border-radius: var(--radius-xs);
}
</style>
