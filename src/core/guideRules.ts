import { boundsOf, makeEllipse, makeRect, type Box } from './geometry'
import { defaultStroke, type Shape } from './model'
import { makeShape } from './shapes'

/**
 * Sizing rules for the two masters. Circle, square and the two rectangles are Google
 * Material's keyline shapes (24 grid), scaled to 16 and rounded so they centre on the
 * ½ grid. The rest are rules of thumb built on the same idea: the less of its box a shape
 * fills, the bigger it has to be to look the same size.
 */

export const MASTERS = [16, 24] as const
export type Master = (typeof MASTERS)[number]

export type Keyline = {
  id: string
  label: string
  sizes: Record<Master, [w: number, h: number]>
  source: 'Material keyline' | 'Rule of thumb'
  note: string
  make: (b: Box) => Shape
}

export const KEYLINES: Keyline[] = [
  {
    id: 'square',
    label: 'Square',
    sizes: { 16: [12, 12], 24: [18, 18] },
    source: 'Material keyline',
    note: 'The reference: every other shape is sized to look as big as this.',
    make: (b) => makeRect(b),
  },
  {
    id: 'circle',
    label: 'Circle',
    sizes: { 16: [13, 13], 24: [20, 20] },
    source: 'Material keyline',
    note: 'Only touches its box at four points, so it goes about 10% wider than the square. At 16 the exact 13.33 is rounded to 13 so it centres on the ½ grid.',
    make: (b) => makeEllipse(b),
  },
  {
    id: 'tall',
    label: 'Tall rectangle',
    sizes: { 16: [10, 13], 24: [16, 20] },
    source: 'Material keyline',
    note: 'The long side matches the circle; the short side shrinks to keep the same weight.',
    make: (b) => makeRect(b),
  },
  {
    id: 'wide',
    label: 'Wide rectangle',
    sizes: { 16: [13, 10], 24: [20, 16] },
    source: 'Material keyline',
    note: 'The tall rectangle turned on its side.',
    make: (b) => makeRect(b),
  },
  {
    id: 'squircle',
    label: 'Squircle',
    sizes: { 16: [12.5, 12.5], 24: [19, 19] },
    source: 'Rule of thumb',
    note: 'Between the square and the circle. At 16 it only centres on the ¼ grid.',
    make: (b) => makeShape('squircle', { square: 0.6 }, b),
  },
  {
    id: 'triangle',
    label: 'Triangle',
    sizes: { 16: [14, 12], 24: [21, 18] },
    source: 'Rule of thumb',
    note: 'The point carries little weight, so it goes wider than the square. Its weight sits low: after centring, nudge it up about 0.5 (16) or 0.75 (24).',
    make: (b) => makeShape('polygon', { sides: 3 }, b),
  },
  {
    id: 'diamond',
    label: 'Diamond',
    sizes: { 16: [14, 14], 24: [21, 21] },
    source: 'Rule of thumb',
    note: 'Touches its box only at four tips, so it can match or pass the circle.',
    make: (b) => makeShape('polygon', { sides: 4 }, b),
  },
  {
    id: 'star',
    label: 'Star',
    sizes: { 16: [14, 14], 24: [21, 21] },
    source: 'Rule of thumb',
    note: 'Mostly empty corners, so the tips reach past the circle.',
    make: (b) => makeShape('star', { points: 5, inner: 0.4 }, b),
  },
  {
    id: 'sparkle',
    label: 'Sparkle',
    sizes: { 16: [14, 14], 24: [21, 21] },
    source: 'Rule of thumb',
    note: 'Even emptier than a star; let the tips reach the edge of the live area.',
    make: (b) => makeShape('sparkle', { points: 4, pinch: 0.75 }, b),
  },
  {
    id: 'heart',
    label: 'Heart',
    sizes: { 16: [14, 13], 24: [21, 19] },
    source: 'Rule of thumb',
    note: 'Wide lobes over a narrow point: a little wider than tall, bigger than the square.',
    make: (b) => makeShape('heart', { cleft: 0.5, point: 0.6 }, b),
  },
  {
    id: 'drop',
    label: 'Drop',
    sizes: { 16: [11, 14], 24: [16, 21] },
    source: 'Rule of thumb',
    note: 'A tall shape whose point weighs little, so it runs taller than the tall rectangle.',
    make: (b) => makeShape('drop', { point: 0.7 }, b),
  },
  {
    id: 'plus',
    label: 'Plus',
    sizes: { 16: [13, 13], 24: [20, 20] },
    source: 'Rule of thumb',
    note: 'Thin arms look light, so it matches the circle rather than the square.',
    make: (b) => makeShape('plus', { thickness: 0.34 }, b),
  },
  {
    id: 'arrow',
    label: 'Arrow',
    sizes: { 16: [14, 12], 24: [21, 18] },
    source: 'Rule of thumb',
    note: 'Like the triangle, the head is mostly point; run it wider than the wide rectangle.',
    make: (b) => makeShape('arrow', { shaft: 0.36, head: 0.45 }, b),
  },
]

/** The box that centres a keyline shape on the master's canvas. */
export function keylineBox(k: Keyline, master: Master): Box {
  const [w, h] = k.sizes[master]
  return { x: (master - w) / 2, y: (master - h) / 2, w, h }
}

/** True when a value lands on a grid of `step` (½ by default). */
export const onGrid = (v: number, step = 0.5) => Math.abs(v / step - Math.round(v / step)) < 1e-6

/** Material's four keyline shapes plus its live area, scaled to any canvas size, for the editor overlay. */
export function keylineGuides(size: number): { circle: Box; square: Box; tall: Box; wide: Box; live: Box } {
  const k = size / 24
  const box = (w: number, h: number): Box => ({ x: (size - w * k) / 2, y: (size - h * k) / 2, w: w * k, h: h * k })
  return { circle: box(20, 20), square: box(18, 18), tall: box(16, 20), wide: box(20, 16), live: box(20, 20) }
}

/**
 * Clear space to keep between ink and the canvas edge: 1.5 at 16, scaled in proportion for
 * every other size (2.25 at 24). It has to be proportional because other sizes follow the
 * source by scaling it, so a shape lined up with the band on one size stays lined up on all.
 */
export const edgePadding = (size: number) => (size * 1.5) / 16

export type SpacingRule = { label: string; value: (s: number, master: Master) => number; unit: string; why: string }

/** Spacing rules, worked out from each master's default stroke `s`. */
export const SPACING: SpacingRule[] = [
  {
    label: 'Edge padding (ink to canvas edge)',
    value: (_s, m) => edgePadding(m),
    unit: 'clear',
    why: '1.5 at 16, scaled in proportion for other sizes (2.25 at 24) so the band lines up on every size. A little more than Material’s 2 of 24, which gives small icons more air inside buttons and circles.',
  },
  {
    label: 'Path inset from the edge',
    value: (s, m) => edgePadding(m) + s / 2,
    unit: 'from edge',
    why: 'Padding plus half the stroke, since the ink spreads half a stroke past the path.',
  },
  {
    label: 'Smallest gap between parts (ink to ink)',
    value: (s) => s,
    unit: 'clear',
    why: 'At least one stroke width. Less and the parts blur together when the icon is drawn at 12–13 pt.',
  },
  {
    label: 'Path distance for that gap',
    value: (s) => s * 2,
    unit: 'path to path',
    why: 'The gap plus a whole stroke: half a stroke spreads out from each side.',
  },
  {
    label: 'Smallest hole or counter (inside width)',
    value: (s) => s * 2,
    unit: 'clear',
    why: 'Holes close up first when an icon is scaled down; two strokes keeps them open.',
  },
  {
    label: 'Smallest dot',
    value: (s) => s + 0.5,
    unit: 'across',
    why: 'Just heavier than the stroke so it reads as a dot, not a speck.',
  },
  {
    label: 'Smallest visible corner radius',
    value: (s) => s / 2,
    unit: 'radius',
    why: 'With round joins a stroke already rounds corners by half its width, so smaller radii change nothing.',
  },
]

export const strokeFor = (m: Master) => defaultStroke(m)

/* ---------- Matching shapes while editing ---------- */

/**
 * A keyline's size at any canvas size: the tables for 16 and 24, and the 24 table scaled for
 * the rest, rounded so the shape still centres on the ½ grid (canvas minus width a whole number).
 */
export function keylineSize(k: Keyline, size: number): [number, number] {
  if (size === 16 || size === 24) return k.sizes[size]
  const fit = (v: number) => {
    const raw = (v * size) / 24
    const whole = Math.round(raw)
    // Odd canvases centre whole widths on the ½ grid too, since (size − w) / 2 lands on .5.
    return Math.abs(raw - whole) < 1e-9 ? raw : whole
  }
  const [w, h] = k.sizes[24]
  return [fit(w), fit(h)]
}

const byId = (id: string) => KEYLINES.find((k) => k.id === id)!

/**
 * Which keyline shape a drawn shape is, if any. Parametric shapes know their type; plain
 * paths are recognised from their points. Returns the size to measure it by too: a rotated
 * parametric shape is measured by its unrotated frame.
 */
export function classify(s: Shape): { k: Keyline; w: number; h: number } | null {
  if (s.gen) {
    const { w, h } = s.gen.frame
    const t = s.gen.type
    const id =
      t === 'polygon' ? (s.gen.v.sides === 3 ? 'triangle' : s.gen.v.sides === 4 ? 'diamond' : 'circle') : KEYLINES.some((k) => k.id === t) ? t : null
    return id ? { k: byId(id), w, h } : null
  }
  if (s.contours.length !== 1 || !s.contours[0].closed) return null
  const nodes = s.contours[0].nodes
  const b = boundsOf([s])
  if (!b || !b.w || !b.h) return null
  const near = (a: number, c: number) => Math.abs(a - c) < 1e-3
  const even = Math.abs(b.w - b.h) <= 0.06 * Math.max(b.w, b.h)
  if (nodes.length === 4 && nodes.every((n) => !n.in && !n.out)) {
    const boxy = nodes.every((n) => (near(n.x, b.x) || near(n.x, b.x + b.w)) && (near(n.y, b.y) || near(n.y, b.y + b.h)))
    if (boxy) return { k: byId(even ? 'square' : b.h > b.w ? 'tall' : 'wide'), w: b.w, h: b.h }
    const mid = nodes.every((n) => near(n.x, b.x + b.w / 2) || near(n.y, b.y + b.h / 2))
    if (mid) return { k: byId('diamond'), w: b.w, h: b.h }
  }
  if (nodes.length === 4 && nodes.every((n) => n.in && n.out) && even) return { k: byId('circle'), w: b.w, h: b.h }
  if (nodes.length === 3 && nodes.every((n) => !n.in && !n.out)) return { k: byId('triangle'), w: b.w, h: b.h }
  return null
}

/**
 * How big each keyline shape should be to look as big as `s` on a canvas of `size`:
 * work out how much bigger than its own keyline `s` is, then scale every keyline by that.
 * Sizes round to ½ so a match centred on a gridded shape stays on the grid.
 */
export function matchesFor(s: Shape, size: number) {
  const found = classify(s)
  const b = boundsOf([s])
  if (!b) return null
  const k0 = found?.k ?? byId('square')
  const [w0, h0] = keylineSize(k0, size)
  const scale = ((found?.w ?? b.w) / w0 + (found?.h ?? b.h) / h0) / 2
  const half = (v: number) => Math.max(0.5, Math.round(v * 2) / 2)
  const [sw, sh] = keylineSize(byId('square'), size)
  return {
    kind: found?.k ?? null,
    looksLike: [half(sw * scale), half(sh * scale)] as [number, number],
    options: KEYLINES.map((k) => {
      const [w, h] = keylineSize(k, size)
      return { k, w: half(w * scale), h: half(h * scale) }
    }),
  }
}

/* ---------- Adding a shape beside another ---------- */

export type Side = 'right' | 'left' | 'above' | 'below'

export type BesideOption = { w: number; h: number; x: number; y: number; tags: string[]; fits: boolean }

/**
 * Sizes for a `k` shape placed beside `s` that line up with it: centred on its middle
 * (left/right) or its centre (above/below). The lined-up side steps down by twice the grid
 * from `s`'s own size, so the centring offset always lands on the grid; the other side
 * follows the keyline shape's proportions. Positions leave `inkGap` of clear space.
 */
export function besideOptions(
  s: Shape,
  size: number,
  k: Keyline,
  side: Side,
  opts: { grid: number; inkGap: number; stroke: number },
): BesideOption[] {
  const b = boundsOf([s])
  const m = matchesFor(s, size)
  if (!b || !m) return []
  const { grid, inkGap, stroke } = opts
  const across = side === 'right' || side === 'left'
  const A = across ? b.h : b.w
  const [kw, kh] = keylineSize(k, 16)
  const snap = (v: number) => Math.max(grid, Math.round(v / grid) * grid)
  const dist = inkGap + stroke
  const look = m.options.find((o) => o.k.id === k.id)!
  const lookA = across ? look.h : look.w

  const out: BesideOption[] = []
  for (let n = 0; ; n++) {
    const a = Math.round((A - 2 * grid * n) * 1000) / 1000
    if (a < Math.max(grid, A * 0.35)) break
    const w = across ? snap((a * kw) / kh) : a
    const h = across ? a : snap((a * kh) / kw)
    const x = side === 'right' ? b.x + b.w + dist : side === 'left' ? b.x - dist - w : b.x + (b.w - w) / 2
    const y = side === 'below' ? b.y + b.h + dist : side === 'above' ? b.y - dist - h : b.y + (b.h - h) / 2
    const ink = stroke / 2
    const fits = x - ink >= 0 && y - ink >= 0 && x + w + ink <= size && y + h + ink <= size
    out.push({ w, h, x, y, tags: n === 0 ? [across ? 'same height' : 'same width'] : [], fits })
  }
  // Tag the size nearest to each landmark: as big to the eye, then ¾, ⅔ and ½ of `s`.
  const tag = (target: number, label: string) => {
    let best: BesideOption | null = null
    for (const o of out) {
      const v = across ? o.h : o.w
      if (!best || Math.abs(v - target) < Math.abs((across ? best.h : best.w) - target)) best = o
    }
    if (best && Math.abs((across ? best.h : best.w) - target) <= grid * 1.01) best.tags.push(label)
  }
  tag(lookA, 'looks as big')
  tag(A * 0.75, '¾')
  tag(A * (2 / 3), '⅔')
  tag(A * 0.5, '½')
  return out
}
