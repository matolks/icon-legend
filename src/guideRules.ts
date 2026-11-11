import { makeEllipse, makeRect, type Box } from './geometry'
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

export type SpacingRule = { label: string; value: (s: number, master: Master) => number; unit: string; why: string }

/** Spacing rules, worked out from each master's default stroke `s`. */
export const SPACING: SpacingRule[] = [
  {
    label: 'Edge padding (ink to canvas edge)',
    value: (_s, m) => (m === 16 ? 1.25 : 2),
    unit: 'clear',
    why: 'Material keeps 2 of 24 empty; at 16 that is 1.33, rounded to 1.25. Leaves room for the icon to sit inside buttons and circles.',
  },
  {
    label: 'Path inset from the edge',
    value: (s, m) => (m === 16 ? 1.25 : 2) + s / 2,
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
