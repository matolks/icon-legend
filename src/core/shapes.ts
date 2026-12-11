import { boundsOf, mapPoints, paintFor, rotatePt, type Box } from './geometry'
import { uid, type Contour, type PathNode, type Pt, type Shape, type ShapeGen } from './model'

/**
 * Parametric shapes. A shape made here keeps its recipe (`gen`) so its sliders stay live
 * while it is moved, resized or rotated. Editing its points turns it into a plain path:
 * `syncGen` drops the recipe as soon as the outline no longer matches it.
 */

export type Param = { key: string; label: string; min: number; max: number; step: number }
/**
 * `unit` shapes are built in a 0–1 box that maps to the frame as is, instead of being
 * stretched to fill it: a crescent stays the slice of a circle rather than being widened.
 */
type Spec = { label: string; params: Param[]; build: (v: Record<string, number>) => Contour[]; unit?: boolean }

const K = 0.5522847498
const node = (x: number, y: number, inH?: Pt, outH?: Pt): PathNode => ({ x, y, in: inH, out: outH, r: 0 })
const corners = (pts: [number, number][]): Contour[] => [{ closed: true, nodes: pts.map(([x, y]) => node(x, y)) }]
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

function ring(count: number, radius: (i: number) => number): Pt[] {
  return Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count
    return { x: Math.cos(a) * radius(i), y: Math.sin(a) * radius(i) }
  })
}

export const SPECS: Record<string, Spec> = {
  polygon: {
    label: 'Polygon',
    params: [{ key: 'sides', label: 'Sides', min: 3, max: 16, step: 1 }],
    build: (v) => corners(ring(Math.round(v.sides), () => 1).map((p) => [p.x, p.y])),
  },
  star: {
    label: 'Star',
    params: [
      { key: 'points', label: 'Points', min: 3, max: 16, step: 1 },
      { key: 'inner', label: 'Inner size', min: 0.1, max: 0.95, step: 0.01 },
    ],
    build: (v) => corners(ring(Math.round(v.points) * 2, (i) => (i % 2 ? v.inner : 1)).map((p) => [p.x, p.y])),
  },
  sparkle: {
    label: 'Sparkle',
    params: [
      { key: 'points', label: 'Points', min: 3, max: 12, step: 1 },
      { key: 'pinch', label: 'Pinch', min: 0, max: 0.95, step: 0.01 },
    ],
    // Each side bows in toward the middle, so the tips stay sharp: ✦
    build: (v) => {
      const o = { x: 0, y: 0 }
      const tips = ring(Math.round(v.points), () => 1)
      return [{ closed: true, nodes: tips.map((t) => node(t.x, t.y, lerp(t, o, v.pinch), lerp(t, o, v.pinch))) }]
    },
  },
  heart: {
    label: 'Heart',
    params: [
      { key: 'cleft', label: 'Cleft', min: 0, max: 1, step: 0.01 },
      { key: 'point', label: 'Point', min: 0, max: 1, step: 0.01 },
    ],
    build: (v) => {
      const c = 0.08 + v.cleft * 0.3
      const a = 0.06 + 0.3 * (1 - v.point)
      return [
        {
          closed: true,
          nodes: [
            node(0.5, c, { x: 0.45, y: c - 0.3 }, { x: 0.55, y: c - 0.3 }),
            node(1, 0.3, { x: 1, y: 0 }, { x: 1, y: 0.56 }),
            node(0.5, 1, { x: 0.5 + a, y: 1 - a }, { x: 0.5 - a, y: 1 - a }),
            node(0, 0.3, { x: 0, y: 0.56 }, { x: 0, y: 0 }),
          ],
        },
      ]
    },
  },
  squircle: {
    label: 'Squircle',
    params: [{ key: 'square', label: 'Squareness', min: 0, max: 1, step: 0.01 }],
    // 0 is a circle, 1 is nearly a square with soft corners.
    build: (v) => {
      const h = 0.5 * (K + (0.98 - K) * v.square)
      return [
        {
          closed: true,
          nodes: [
            node(0.5, 0, { x: 0.5 - h, y: 0 }, { x: 0.5 + h, y: 0 }),
            node(1, 0.5, { x: 1, y: 0.5 - h }, { x: 1, y: 0.5 + h }),
            node(0.5, 1, { x: 0.5 + h, y: 1 }, { x: 0.5 - h, y: 1 }),
            node(0, 0.5, { x: 0, y: 0.5 + h }, { x: 0, y: 0.5 - h }),
          ],
        },
      ]
    },
  },
  drop: {
    label: 'Drop',
    params: [{ key: 'point', label: 'Point', min: 0, max: 1, step: 0.01 }],
    build: (v) => {
      const cy = 0.62
      const ry = 1 - cy
      const s = 0.12 + 0.28 * (1 - v.point)
      return [
        {
          closed: true,
          nodes: [
            node(0.5, 0, { x: 0.5 - s, y: 0.22 }, { x: 0.5 + s, y: 0.22 }),
            node(1, cy, { x: 1, y: cy - ry * 0.9 }, { x: 1, y: cy + ry * K }),
            node(0.5, 1, { x: 0.5 + 0.5 * K, y: 1 }, { x: 0.5 - 0.5 * K, y: 1 }),
            node(0, cy, { x: 0, y: cy + ry * K }, { x: 0, y: cy - ry * 0.9 }),
          ],
        },
      ]
    },
  },
  plus: {
    label: 'Plus',
    params: [{ key: 'thickness', label: 'Thickness', min: 0.05, max: 0.9, step: 0.01 }],
    build: (v) => {
      const a = v.thickness / 2
      const l = 0.5 - a
      const r = 0.5 + a
      return corners([[l, 0], [r, 0], [r, l], [1, l], [1, r], [r, r], [r, 1], [l, 1], [l, r], [0, r], [0, l], [l, l]])
    },
  },
  moon: {
    label: 'Moon',
    unit: true,
    params: [{ key: 'phase', label: 'Phase', min: -0.9, max: 0.9, step: 0.01 }],
    // The lit part, lit from the left like a waning moon: the outer edge is the left half of
    // the circle; the terminator is half an ellipse whose middle sits at `phase` × radius
    // right of centre. Below 0 it curves in (crescent), 0 is a half moon, above 0 gibbous.
    build: (v) => {
      const r = 0.5
      const t = v.phase
      const k = r * K
      return [
        {
          closed: true,
          nodes: [
            node(0.5, 0, { x: 0.5 + t * k, y: 0 }, { x: 0.5 - k, y: 0 }),
            node(0, 0.5, { x: 0, y: 0.5 - k }, { x: 0, y: 0.5 + k }),
            node(0.5, 1, { x: 0.5 - k, y: 1 }, { x: 0.5 + t * k, y: 1 }),
            node(0.5 + t * r, 0.5, { x: 0.5 + t * r, y: 0.5 + k }, { x: 0.5 + t * r, y: 0.5 - k }),
          ],
        },
      ]
    },
  },
  arrow: {
    label: 'Arrow',
    params: [
      { key: 'shaft', label: 'Shaft', min: 0.05, max: 0.9, step: 0.01 },
      { key: 'head', label: 'Head length', min: 0.1, max: 0.9, step: 0.01 },
    ],
    build: (v) => {
      const a = v.shaft / 2
      const x = 1 - v.head
      return corners([[0, 0.5 - a], [x, 0.5 - a], [x, 0], [1, 0.5], [x, 1], [x, 0.5 + a], [0, 0.5 + a]])
    },
  },
}

export type Preset = { id: string; label: string; type: keyof typeof SPECS; v: Record<string, number> }

export const PRESETS: Preset[] = [
  { id: 'triangle', label: 'Triangle', type: 'polygon', v: { sides: 3 } },
  { id: 'diamond', label: 'Diamond', type: 'polygon', v: { sides: 4 } },
  { id: 'polygon', label: 'Hexagon', type: 'polygon', v: { sides: 6 } },
  { id: 'star', label: 'Star', type: 'star', v: { points: 5, inner: 0.4 } },
  { id: 'sparkle', label: 'Sparkle', type: 'sparkle', v: { points: 4, pinch: 0.75 } },
  { id: 'heart', label: 'Heart', type: 'heart', v: { cleft: 0.5, point: 0.6 } },
  { id: 'squircle', label: 'Squircle', type: 'squircle', v: { square: 0.6 } },
  { id: 'drop', label: 'Drop', type: 'drop', v: { point: 0.7 } },
  { id: 'plus', label: 'Plus', type: 'plus', v: { thickness: 0.34 } },
  { id: 'arrow', label: 'Arrow', type: 'arrow', v: { shaft: 0.36, head: 0.45 } },
  { id: 'moon', label: 'Moon', type: 'moon', v: { phase: 0.45 } },
]

const round = (n: number) => Math.round(n * 1000) / 1000

/** The outline a recipe describes: built in a unit box, stretched to the frame, then turned. */
export function buildContours(gen: ShapeGen): Contour[] {
  const spec = SPECS[gen.type]
  const raw = spec.build(gen.v)
  const b = spec.unit ? { x: 0, y: 0, w: 1, h: 1 } : boundsOf([{ id: '', contours: raw, fill: false, stroke: true }])!
  const f = gen.frame
  const cx = f.x + f.w / 2
  const cy = f.y + f.h / 2
  const a = (gen.angle * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  const map = (p: Pt): Pt => {
    const x = f.x + ((p.x - b.x) / (b.w || 1)) * f.w - cx
    const y = f.y + ((p.y - b.y) / (b.h || 1)) * f.h - cy
    return { x: round(cx + x * cos - y * sin), y: round(cy + x * sin + y * cos) }
  }
  return raw.map((c) => ({
    closed: c.closed,
    nodes: c.nodes.map((n) => ({ ...map(n), in: n.in && map(n.in), out: n.out && map(n.out), r: 0 })),
  }))
}

export function makeShape(type: string, v: Record<string, number>, frame: Box): Shape {
  const gen: ShapeGen = { type, v: { ...v }, frame: { ...frame }, angle: 0 }
  const contours = buildContours(gen)
  return { id: uid(), contours, ...paintFor(contours), gen }
}

/** Rebuild a shape from new settings, keeping the corner radius it had. */
export function regenerate(s: Shape, v: Record<string, number>): Shape {
  if (!s.gen) return s
  const gen = { ...s.gen, v: { ...s.gen.v, ...v } }
  const old = s.contours.flatMap((c) => c.nodes.map((n) => n.r))
  const maxR = old.length ? Math.max(...old) : 0
  const built = buildContours(gen)
  const same = built.reduce((k, c) => k + c.nodes.length, 0) === old.length
  let i = 0
  return {
    ...s,
    gen,
    contours: built.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...n, r: same ? old[i++] : maxR })) })),
  }
}

const near = (a?: Pt, b?: Pt) => (!a && !b) || (!!a && !!b && Math.abs(a.x - b.x) < 0.005 && Math.abs(a.y - b.y) < 0.005)

/** Keep the recipe only while the outline still matches it. */
export function syncGen(s: Shape): Shape {
  if (!s.gen) return s
  if (!SPECS[s.gen.type]) return { ...s, gen: undefined }
  const built = buildContours(s.gen)
  const ok =
    built.length === s.contours.length &&
    built.every((c, ci) => {
      const own = s.contours[ci]
      return (
        own.closed === c.closed &&
        own.nodes.length === c.nodes.length &&
        c.nodes.every((n, ni) => near(n, own.nodes[ni]) && near(n.in, own.nodes[ni].in) && near(n.out, own.nodes[ni].out))
      )
    })
  if (ok) return s
  const { gen: _dropped, ...plain } = s
  return plain
}

/* ---------- Resizing a turned shape along its own sides ---------- */

export type TurnedFrame = { angle: number; pivot: Pt; box: Box }

/**
 * For a shape turned to an angle that isn't a quarter turn: its angle, its pivot and its
 * box measured along its own sides (as if it were turned back). Null for upright shapes,
 * which resize along the canvas as usual.
 */
export function turnedFrame(s: Shape): TurnedFrame | null {
  if (!s.turn) return null
  const a = s.turn.angle
  const off = ((a % 90) + 90) % 90
  if (off < 1e-6 || 90 - off < 1e-6) return null
  const pivot = { x: s.turn.x, y: s.turn.y }
  const box = boundsOf([mapPoints(s, (p) => rotatePt(p, pivot, -a))])
  return box && { angle: a, pivot, box }
}

/**
 * Stretch a turned shape along its own sides: turn it back, scale it from `anchor` (in
 * that turned-back space), and turn it again. It keeps its angle and stays rectangular,
 * so Straighten brings it back square. Adjustable shapes get a new frame instead.
 */
export function scaleTurned(s: Shape, t: TurnedFrame, sx: number, sy: number, anchor: Pt): Shape {
  const r = (v: number) => Math.round(v * 10000) / 10000
  const f = (p: Pt) => {
    const l = rotatePt(p, t.pivot, -t.angle)
    const w = rotatePt({ x: anchor.x + (l.x - anchor.x) * sx, y: anchor.y + (l.y - anchor.y) * sy }, t.pivot, t.angle)
    return { x: r(w.x), y: r(w.y) }
  }
  const out = mapPoints(s, f)
  if (!s.gen) return out
  const fr = s.gen.frame
  const lc = rotatePt({ x: fr.x + fr.w / 2, y: fr.y + fr.h / 2 }, t.pivot, -t.angle)
  const cw = rotatePt({ x: anchor.x + (lc.x - anchor.x) * sx, y: anchor.y + (lc.y - anchor.y) * sy }, t.pivot, t.angle)
  const w = Math.abs(fr.w * sx)
  const h = Math.abs(fr.h * sy)
  return regenerate({ ...out, gen: { ...s.gen, frame: { x: cw.x - w / 2, y: cw.y - h / 2, w, h } } }, {})
}
