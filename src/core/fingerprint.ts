import type { Shape } from './model'
import { rasterize } from './render'

/**
 * A style fingerprint: a few numbers that say how a set of icons is drawn, measured from the
 * pixels and the paths. Every measure is scaled to a 24 px canvas, so icons of any size
 * compare. A library's fingerprint is the spread of those numbers over its best icons, and a
 * draft's style score is how far its own numbers sit from that spread.
 */

export type Metrics = {
  /** Typical thickness of the ink in px: twice its area over its edge length. */
  weight: number
  /** Share of the canvas that's ink. */
  coverage: number
  /** Share of the drawing's own box that's ink. */
  fill: number
  /** Narrowest gap between separate parts, or width of the thinnest cut-out, in px. Missing: no gaps. */
  gap?: number
  /** Edge length per square root of ink area: more edge for the ink means more detail. */
  detail: number
  /** Separate parts plus holes. */
  parts: number
  /** Sharp corners per 24 px of path. */
  corners: number
  /** Share of rounded corners among all corners (radius set on the node). */
  rounded: number
  /** Straight path length by direction: along the axes, at 45°, and at any other angle. */
  angles: { axis: number; diagonal: number; other: number }
  /** How far the ink's centre of mass sits from the canvas centre, as a share of the canvas. */
  offCentre: number
}

export type Measure = keyof Omit<Metrics, 'angles'> | 'axis' | 'diagonal'
export const MEASURES: Measure[] = ['weight', 'coverage', 'fill', 'gap', 'detail', 'parts', 'corners', 'rounded', 'axis', 'diagonal', 'offCentre']

/** Words for each measure, for notes to the person and the model. */
export const MEASURE_WORDS: Record<Measure, [string, string]> = {
  weight: ['thinner lines', 'heavier lines'],
  coverage: ['less ink overall', 'more ink overall'],
  fill: ['more open shapes', 'more solid shapes'],
  gap: ['tighter gaps', 'wider gaps'],
  detail: ['less detail', 'more detail'],
  parts: ['fewer parts', 'more parts'],
  corners: ['fewer sharp corners', 'more sharp corners'],
  rounded: ['sharper corners', 'rounder corners'],
  axis: ['fewer straight up-and-down lines', 'more straight up-and-down lines'],
  diagonal: ['fewer 45° lines', 'more 45° lines'],
  offCentre: ['better centred', 'less centred'],
}

export const valueOf = (m: Metrics, k: Measure): number | undefined => (k === 'axis' || k === 'diagonal' ? m.angles[k] : m[k])

export function measure(shapes: Shape[], size: number, strokeWidth: number): Metrics {
  const shown = shapes.filter((s) => !s.hidden)
  const k = 24 / size
  const scale = Math.max(2, Math.round(96 / size))
  const r = rasterize(shown, size, strokeWidth, scale, 1)
  const { w, h } = r
  const on = (i: number) => r.ink[i] > 127
  let area = 0
  let edge = 0
  let sx = 0
  let sy = 0
  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1
  for (let i = 0; i < w * h; i++) {
    if (!on(i)) continue
    const x = i % w
    const y = (i / w) | 0
    area++
    sx += x
    sy += y
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx
      const ny = y + dy
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || !on(ny * w + nx)) edge++
    }
  }
  const px = (n: number) => (n / scale) * k
  const areaPx = area / (scale * scale)
  const edgePx = edge / scale
  const box = maxX >= 0 ? (maxX - minX + 1) * (maxY - minY + 1) : 1
  const { parts, holes, gap } = gaps(r.ink, w, h, scale)
  const paths = pathMeasures(shown, k)
  const cx = area ? sx / area + 0.5 : w / 2
  const cy = area ? sy / area + 0.5 : h / 2
  return {
    weight: edgePx ? round(((2 * areaPx) / edgePx) * k) : 0,
    coverage: round(area / (w * h)),
    fill: round(area / box),
    ...(gap === undefined ? {} : { gap: round(px(gap)) }),
    detail: area ? round(edgePx / Math.sqrt(areaPx)) : 0,
    parts: parts + holes,
    corners: paths.corners,
    rounded: paths.rounded,
    angles: paths.angles,
    offCentre: round(Math.hypot(cx - w / 2, cy - h / 2) / w),
  }
}

const round = (n: number) => Math.round(n * 1000) / 1000

/**
 * Parts, holes and how narrow the gaps run. Background spreads out from every part at once; where
 * two parts' fronts meet, the gap between them is the two distances added. A hole's width is
 * twice its area over its edge length.
 */
function gaps(ink: Uint8Array, w: number, h: number, scale: number): { parts: number; holes: number; gap?: number } {
  const n = w * h
  const label = new Int32Array(n).fill(-1)
  const crumbs = (scale * scale) / 2
  let parts = 0
  for (let s = 0; s < n; s++) {
    if (label[s] >= 0 || ink[s] <= 127) continue
    const stack = [s]
    const mine = [s]
    label[s] = parts
    while (stack.length) {
      const i = stack.pop()!
      const x = i % w
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= n || label[j] >= 0 || ink[j] <= 127) continue
        label[j] = parts
        stack.push(j)
        mine.push(j)
      }
    }
    if (mine.length < crumbs) for (const i of mine) label[i] = -2
    else parts++
  }
  // Holes: background regions that don't touch the edge of the canvas.
  const bg = new Int32Array(n).fill(-1)
  let holes = 0
  // Every gap width seen: each hole once, and each seam pixel where two parts' fronts meet.
  const widths: number[] = []
  let region = 0
  for (let s = 0; s < n; s++) {
    if (bg[s] >= 0 || ink[s] > 127) continue
    const stack = [s]
    bg[s] = region
    let count = 0
    let border = 0
    let edgeOut = false
    while (stack.length) {
      const i = stack.pop()!
      count++
      const x = i % w
      const y = (i / w) | 0
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edgeOut = true
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j < 0) continue
        if (ink[j] > 127) {
          border++
          continue
        }
        if (bg[j] >= 0) continue
        bg[j] = region
        stack.push(j)
      }
    }
    region++
    if (!edgeOut && count >= crumbs) {
      holes++
      widths.push((2 * count) / border)
    }
  }
  // Fronts from each part across the background, by city-block steps.
  if (parts > 1) {
    const dist = new Int32Array(n).fill(-1)
    const from = new Int32Array(n).fill(-1)
    let queue: number[] = []
    for (let i = 0; i < n; i++)
      if (label[i] >= 0) {
        dist[i] = 0
        from[i] = label[i]
        queue.push(i)
      }
    const limit = 6 * scale
    for (let d = 0; queue.length && d < limit; d++) {
      const next: number[] = []
      for (const i of queue) {
        const x = i % w
        for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
          if (j < 0 || j >= n) continue
          if (dist[j] < 0) {
            dist[j] = d + 1
            from[j] = from[i]
            next.push(j)
          } else if (from[j] >= 0 && from[j] !== from[i] && dist[j] >= dist[i]) widths.push(dist[i] + dist[j])
        }
      }
      queue = next
    }
  }
  // The narrow end of the gaps, not the single narrowest pixel: a gap that tapers to a point
  // (a hand against a boulder) shouldn't read as touching.
  widths.sort((a, b) => a - b)
  return { parts, holes, ...(widths.length ? { gap: widths[Math.floor(widths.length / 5)] } : {}) }
}

/** Corners and straight-line directions, read from the paths themselves. */
function pathMeasures(shapes: Shape[], k: number) {
  let length = 0
  let corners = 0
  let rounded = 0
  const angles = { axis: 0, diagonal: 0, other: 0 }
  for (const s of shapes)
    for (const c of s.contours) {
      const ns = c.nodes
      const m = ns.length
      if (m < 2) continue
      const segs = c.closed ? m : m - 1
      for (let i = 0; i < segs; i++) {
        const a = ns[i]
        const b = ns[(i + 1) % m]
        const len = Math.hypot(b.x - a.x, b.y - a.y) * k
        length += len
        if (!a.out && !b.in && len > 0) {
          const deg = ((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI + 180) % 90
          const off = Math.min(deg, 90 - deg)
          if (off < 3) angles.axis += len
          else if (Math.abs(deg - 45) < 3) angles.diagonal += len
          else angles.other += len
        }
      }
      for (let i = 0; i < m; i++) {
        if (!c.closed && (i === 0 || i === m - 1)) continue
        const n = ns[i]
        const p = ns[(i - 1 + m) % m]
        const q = ns[(i + 1) % m]
        const tin = n.in ?? p
        const tout = n.out ?? q
        const ax = n.x - tin.x
        const ay = n.y - tin.y
        const bx = tout.x - n.x
        const by = tout.y - n.y
        const la = Math.hypot(ax, ay)
        const lb = Math.hypot(bx, by)
        if (la < 1e-6 || lb < 1e-6) continue
        const turn = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb))))
        if (turn < (25 * Math.PI) / 180) continue
        corners++
        if (n.r > 0) rounded++
      }
    }
  const straight = angles.axis + angles.diagonal + angles.other
  const share = (v: number) => (straight ? round(v / straight) : 0)
  return {
    corners: length ? round((corners - rounded) / (length / 24)) : 0,
    rounded: corners ? round(rounded / corners) : 0,
    angles: { axis: share(angles.axis), diagonal: share(angles.diagonal), other: share(angles.other) },
  }
}

/** The spread of each measure over a set of icons: middle value and how far they range. */
export type Fingerprint = { n: number; mid: Partial<Record<Measure, number>>; spread: Partial<Record<Measure, number>> }

/** How much a measure may vary before it counts as off, at the least: no library is that uniform. */
const FLOOR: Record<Measure, number> = { weight: 0.25, coverage: 0.03, fill: 0.06, gap: 0.3, detail: 0.6, parts: 1, corners: 0.4, rounded: 0.15, axis: 0.12, diagonal: 0.08, offCentre: 0.015 }

export function fingerprint(all: Metrics[]): Fingerprint {
  const mid: Fingerprint['mid'] = {}
  const spread: Fingerprint['spread'] = {}
  for (const m of MEASURES) {
    const vs = all.map((x) => valueOf(x, m)).filter((v): v is number => v !== undefined).sort((a, b) => a - b)
    if (!vs.length) continue
    const med = vs[Math.floor(vs.length / 2)]
    const dev = vs.map((v) => Math.abs(v - med)).sort((a, b) => a - b)
    // 1.48 × the median deviation estimates the standard deviation without letting one odd icon in.
    mid[m] = med
    spread[m] = Math.max(FLOOR[m], 1.48 * dev[Math.floor(dev.length / 2)])
  }
  return { n: all.length, mid, spread }
}

/** How much each measure counts. Learned from the person's picks; 1 each to start. */
export type Weights = Partial<Record<Measure, number>>

/** Each measure's distance from the fingerprint, in spreads (signed: above or below the middle). */
export function offsets(m: Metrics, f: Fingerprint): Partial<Record<Measure, number>> {
  const out: Partial<Record<Measure, number>> = {}
  for (const k of MEASURES) {
    const v = valueOf(m, k)
    const mid = f.mid[k]
    if (v === undefined || mid === undefined) continue
    out[k] = (v - mid) / (f.spread[k] ?? FLOOR[k])
  }
  return out
}

/**
 * The style score, 0 to 100: 100 sits right on the fingerprint, about 60 is one spread off on
 * average, and it falls quickly past two. Each measure counts by its weight.
 */
export function styleScore(m: Metrics, f: Fingerprint, weights: Weights = {}): number {
  const off = offsets(m, f)
  let sum = 0
  let total = 0
  for (const [k, z] of Object.entries(off) as [Measure, number][]) {
    const wt = weights[k] ?? 1
    // Past three spreads it's simply wrong; don't let one measure swamp the rest.
    const c = Math.min(Math.abs(z), 3)
    sum += wt * c * c
    total += wt
  }
  if (!total) return 100
  return Math.round(100 * Math.exp(-sum / total / 2))
}

/** The measures furthest off, worst first, in words: "heavier lines", "fewer parts". */
export function whatsOff(m: Metrics, f: Fingerprint, weights: Weights = {}, limit = 3): string[] {
  return (Object.entries(offsets(m, f)) as [Measure, number][])
    .map(([k, z]) => ({ k, z, bad: Math.abs(z) * (weights[k] ?? 1) }))
    .filter((x) => Math.abs(x.z) > 1)
    .sort((a, b) => b.bad - a.bad)
    .slice(0, limit)
    .map(({ k, z }) => MEASURE_WORDS[k][z > 0 ? 1 : 0])
}

/**
 * The bar a draft has to reach: the score that most of the library's own icons get against the
 * library, each left out of its own fingerprint. The lower quarter, so a fair icon passes.
 */
export function libraryBar(all: Metrics[], weights: Weights = {}): number {
  if (all.length < 3) return 0
  const scores = all.map((m, i) => styleScore(m, fingerprint(all.filter((_, j) => j !== i)), weights)).sort((a, b) => a - b)
  return scores[Math.floor(scores.length / 4)]
}

/** The icons whose numbers sit nearest to a drawing's, nearest first. */
export function closest<T>(target: Metrics, icons: { item: T; metrics: Metrics }[], f: Fingerprint, n = 3): T[] {
  const dist = (m: Metrics) => {
    const a = offsets(target, f)
    const b = offsets(m, f)
    let d = 0
    for (const k of MEASURES) if (a[k] !== undefined && b[k] !== undefined) d += (a[k]! - b[k]!) ** 2
    return d
  }
  return icons
    .map((x) => ({ x, d: dist(x.metrics) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
    .map(({ x }) => x.item)
}
