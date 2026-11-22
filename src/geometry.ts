import { uid, type Contour, type PathNode, type Pt, type Shape } from './model'

const KAPPA = 0.5522847498

export type Box = { x: number; y: number; w: number; h: number }
type Seg = { p0: Pt; c1: Pt; c2: Pt; p1: Pt; line: boolean }

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y })
const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y })
const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k })
const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
const xy = (p: Pt): Pt => ({ x: p.x, y: p.y })
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)
const norm = (a: Pt): Pt => {
  const l = Math.hypot(a.x, a.y) || 1
  return { x: a.x / l, y: a.y / l }
}

function segOf(a: PathNode, b: PathNode): Seg {
  return { p0: xy(a), c1: xy(a.out ?? a), c2: xy(b.in ?? b), p1: xy(b), line: !a.out && !b.in }
}

function pointAt(s: Seg, t: number): Pt {
  if (s.line) return lerp(s.p0, s.p1, t)
  const ab = lerp(s.p0, s.c1, t)
  const bc = lerp(s.c1, s.c2, t)
  const cd = lerp(s.c2, s.p1, t)
  return lerp(lerp(ab, bc, t), lerp(bc, cd, t), t)
}

function startDir(s: Seg): Pt {
  for (const q of [s.c1, s.c2, s.p1]) if (dist(q, s.p0) > 1e-6) return norm(sub(q, s.p0))
  return { x: 1, y: 0 }
}

function endDir(s: Seg): Pt {
  for (const q of [s.c2, s.c1, s.p0]) if (dist(q, s.p1) > 1e-6) return norm(sub(s.p1, q))
  return { x: 1, y: 0 }
}

/** Direction of travel at t, even where the curve is too short to measure from its points. */
function tangentAt(s: Seg, t: number): Pt {
  if (s.line) return norm(sub(s.p1, s.p0))
  const u = 1 - t
  const d = add(add(mul(sub(s.c1, s.p0), 3 * u * u), mul(sub(s.c2, s.c1), 6 * u * t)), mul(sub(s.p1, s.c2), 3 * t * t))
  if (Math.hypot(d.x, d.y) > 1e-9) return norm(d)
  return norm(sub(pointAt(s, Math.min(1, t + 1e-3)), pointAt(s, Math.max(0, t - 1e-3))))
}

function segLength(s: Seg): number {
  if (s.line) return dist(s.p0, s.p1)
  let total = 0
  let prev = s.p0
  for (let i = 1; i <= 48; i++) {
    const p = pointAt(s, i / 48)
    total += dist(prev, p)
    prev = p
  }
  return total
}

/** The t value that lies `d` along the segment, measured from its start. */
function tAtDistance(s: Seg, d: number): number {
  const L = segLength(s)
  if (L <= 1e-9) return 0
  if (s.line) return Math.min(1, d / L)
  let walked = 0
  let prev = s.p0
  for (let i = 1; i <= 48; i++) {
    const p = pointAt(s, i / 48)
    const step = dist(prev, p)
    if (walked + step >= d) return (i - 1 + (d - walked) / (step || 1)) / 48
    walked += step
    prev = p
  }
  return 1
}

function splitSeg(s: Seg, t: number): [Seg, Seg] {
  if (s.line) {
    const m = lerp(s.p0, s.p1, t)
    return [
      { p0: s.p0, c1: s.p0, c2: m, p1: m, line: true },
      { p0: m, c1: m, c2: s.p1, p1: s.p1, line: true },
    ]
  }
  const ab = lerp(s.p0, s.c1, t)
  const bc = lerp(s.c1, s.c2, t)
  const cd = lerp(s.c2, s.p1, t)
  const abc = lerp(ab, bc, t)
  const bcd = lerp(bc, cd, t)
  const m = lerp(abc, bcd, t)
  return [
    { p0: s.p0, c1: ab, c2: abc, p1: m, line: s.line },
    { p0: m, c1: bcd, c2: cd, p1: s.p1, line: s.line },
  ]
}

function subSeg(s: Seg, t0: number, t1: number): Seg {
  const left = t1 < 1 ? splitSeg(s, t1)[0] : s
  return t0 > 0 ? splitSeg(left, t0 / (t1 || 1))[1] : left
}

/** Replace every rounded corner with real curve geometry. Works on lines and curves. */
export function bakeContour(c: Contour): Contour {
  return bakeContourMapped(c).contour
}

/**
 * bakeContour, plus where each original point ended up: `last[i]` is the index of the last
 * new point made from point i (a rounded corner becomes two points, the ends of its arc).
 * Side i of the original then runs from new point last[i] to the next.
 */
export function bakeContourMapped(c: Contour): { contour: Contour; last: number[] } {
  const ns = c.nodes
  const n = ns.length
  if (n < 3 || !ns.some((x) => x.r > 0)) return { contour: c, last: ns.map((_, i) => i) }
  const segCount = c.closed ? n : n - 1
  const segs = Array.from({ length: segCount }, (_, i) => segOf(ns[i], ns[(i + 1) % n]))
  const lengths = segs.map(segLength)
  const want = new Array<number>(n).fill(0)
  const theta = new Array<number>(n).fill(0)

  for (let i = 0; i < n; i++) {
    if (ns[i].r <= 0 || (!c.closed && (i === 0 || i === n - 1))) continue
    const dIn = endDir(segs[(i - 1 + n) % n])
    const dOut = startDir(segs[i])
    const cos = Math.max(-1, Math.min(1, -(dIn.x * dOut.x + dIn.y * dOut.y)))
    const a = Math.acos(cos)
    if (a < 0.02 || a > Math.PI - 0.04) continue // already smooth or folded back
    theta[i] = a
    want[i] = ns[i].r / Math.tan(a / 2)
  }

  // Adjacent corners share the segment between them.
  const factor = new Array<number>(n).fill(1)
  segs.forEach((_, i) => {
    const a = i
    const b = (i + 1) % n
    const total = want[a] + want[b]
    if (total > lengths[i] && total > 0) {
      const f = lengths[i] / total
      factor[a] = Math.min(factor[a], f)
      factor[b] = Math.min(factor[b], f)
    }
  })
  const d = want.map((w, i) => w * factor[i])

  const t0s: number[] = []
  const t1s: number[] = []
  const trimmed = segs.map((s, i) => {
    const b = (i + 1) % n
    const t0 = d[i] > 0 ? tAtDistance(s, d[i]) : 0
    const t1 = d[b] > 0 ? tAtDistance(s, lengths[i] - d[b]) : 1
    t0s.push(t0)
    t1s.push(Math.max(t0, t1))
    return subSeg(s, t0, Math.max(t0, t1))
  })
  // When two corners use up a whole side (a skinny shape with a big radius) the side left
  // between them has no length, so it has no direction of its own. Take the direction from
  // the original side instead; guessing gave lopsided curves on one end.
  const dirIn = (k: number) => (segLength(trimmed[k]) > 1e-6 ? endDir(trimmed[k]) : tangentAt(segs[k], t1s[k]))
  const dirOut = (k: number) => (segLength(trimmed[k]) > 1e-6 ? startDir(trimmed[k]) : tangentAt(segs[k], t0s[k]))

  const out: PathNode[] = []
  const last: number[] = []
  for (let i = 0; i < n; i++) {
    const before = c.closed || i > 0 ? trimmed[(i - 1 + n) % n] : undefined
    const after = c.closed || i < n - 1 ? trimmed[i] : undefined
    const inH = before && !before.line ? xy(before.c2) : undefined
    const outH = after && !after.line ? xy(after.c1) : undefined
    if (d[i] > 0 && before && after) {
      const radius = d[i] * Math.tan(theta[i] / 2)
      const h = (4 / 3) * Math.tan((Math.PI - theta[i]) / 4) * radius
      const a = before.p1
      const b = after.p0
      out.push({ ...a, in: inH, out: add(a, mul(dirIn((i - 1 + n) % n), h)), r: 0 })
      out.push({ ...b, in: sub(b, mul(dirOut(i), h)), out: outH, r: 0 })
    } else {
      out.push({ ...xy(ns[i]), in: inH, out: outH, r: 0, ...(ns[i].arc ? { arc: true } : {}) })
    }
    last.push(out.length - 1)
  }
  return { contour: { closed: c.closed, nodes: out }, last }
}

/**
 * The angle inside each corner (radians), or null where there's no corner to round: open
 * ends, and points where the path runs straight or smooth through.
 */
export function cornerAngles(c: Contour): (number | null)[] {
  const n = c.nodes.length
  const segs = Array.from({ length: c.closed ? n : n - 1 }, (_, i) => segOf(c.nodes[i], c.nodes[(i + 1) % n]))
  return c.nodes.map((_, i) => {
    if (n < 3 || (!c.closed && (i === 0 || i === n - 1))) return null
    const dIn = endDir(segs[(i - 1 + n) % n])
    const dOut = startDir(segs[i])
    const a = Math.acos(Math.max(-1, Math.min(1, -(dIn.x * dOut.x + dIn.y * dOut.y))))
    return a < 0.02 || a > Math.PI - 0.04 ? null : a
  })
}

/**
 * Radii that round every corner by the same amount to the eye. A corner is cut back
 * r / tan(angle / 2) along each side, so equal cuts need bigger radii on wide corners
 * and smaller ones on sharp corners. Scaled so the average radius stays `r`.
 */
export function evenRadii(c: Contour, r: number): number[] {
  const angles = cornerAngles(c)
  const tans = angles.map((a) => (a === null ? null : Math.tan(a / 2)))
  const real = tans.filter((t): t is number => t !== null)
  if (!real.length) return c.nodes.map((n) => n.r)
  const cut = r / (real.reduce((s, t) => s + t, 0) / real.length)
  return tans.map((t) => (t === null ? 0 : Math.round(cut * t * 100) / 100))
}

const fmt = (v: number) => String(Math.round(v * 1000) / 1000)

export function contourD(raw: Contour): string {
  const c = bakeContour(raw)
  const ns = c.nodes
  if (!ns.length) return ''
  const parts = [`M${fmt(ns[0].x)} ${fmt(ns[0].y)}`]
  const seg = (a: PathNode, b: PathNode, closing: boolean) => {
    if (a.out || b.in) {
      const p = a.out ?? a
      const q = b.in ?? b
      parts.push(`C${fmt(p.x)} ${fmt(p.y)} ${fmt(q.x)} ${fmt(q.y)} ${fmt(b.x)} ${fmt(b.y)}`)
    } else if (!closing) {
      parts.push(`L${fmt(b.x)} ${fmt(b.y)}`)
    }
  }
  for (let i = 1; i < ns.length; i++) seg(ns[i - 1], ns[i], false)
  if (c.closed) {
    seg(ns[ns.length - 1], ns[0], true)
    parts.push('Z')
  }
  return parts.join('')
}

export const shapeD = (s: Shape) => s.contours.map(contourD).join('')

function contourSegs(c: Contour): Seg[] {
  const n = c.nodes.length
  const count = c.closed ? n : n - 1
  return Array.from({ length: Math.max(0, count) }, (_, i) => segOf(c.nodes[i], c.nodes[(i + 1) % n]))
}

export function boundsOf(shapes: Shape[]): Box | null {
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const take = (p: Pt) => {
    x0 = Math.min(x0, p.x)
    y0 = Math.min(y0, p.y)
    x1 = Math.max(x1, p.x)
    y1 = Math.max(y1, p.y)
  }
  for (const s of shapes)
    for (const c of s.contours) {
      c.nodes.forEach(take)
      for (const g of contourSegs(c)) if (!g.line) for (const t of extremaOf(g)) take(pointAt(g, t))
    }
  if (x0 === Infinity) return null
  // Exact extremes still carry float noise (2.0000001); keep sizes readable.
  const r = (v: number) => Math.round(v * 10000) / 10000
  return { x: r(x0), y: r(y0), w: r(x1 - x0), h: r(y1 - y0) }
}

/** Where a curve turns back on itself in x or y: the roots of its derivative inside (0, 1). */
function extremaOf(s: Seg): number[] {
  const ts: number[] = []
  for (const k of ['x', 'y'] as const) {
    const a = -s.p0[k] + 3 * s.c1[k] - 3 * s.c2[k] + s.p1[k]
    const b = 2 * (s.p0[k] - 2 * s.c1[k] + s.c2[k])
    const c = s.c1[k] - s.p0[k]
    if (Math.abs(a) < 1e-12) {
      if (Math.abs(b) > 1e-12) ts.push(-c / b)
      continue
    }
    const disc = b * b - 4 * a * c
    if (disc < 0) continue
    const q = Math.sqrt(disc)
    ts.push((-b + q) / (2 * a), (-b - q) / (2 * a))
  }
  return ts.filter((t) => t > 0 && t < 1)
}

export type Gap = { axis: 'x' | 'y'; from: number; to: number; at: number; wall: boolean }
export type Measured = { box: Box; pad: number }

/**
 * The visible space on each side of a selection: to the nearest shape, else to the canvas wall.
 * `pad` is how far ink extends past the path (half the stroke). A shape that encloses the
 * selection is measured to its inner edge. A negative gap means the selection is past the wall.
 */
export function measureGaps(sel: Box, pad: number, others: Measured[], size: number): Gap[] {
  const gaps: Gap[] = []
  const len = (b: Box, a: 'x' | 'y') => (a === 'x' ? b.w : b.h)

  for (const axis of ['x', 'y'] as const) {
    const cross = axis === 'x' ? 'y' : 'x'
    const lo = sel[axis] - pad
    const hi = sel[axis] + len(sel, axis) + pad
    const crossLo = sel[cross]
    const crossHi = sel[cross] + len(sel, cross)

    let before: { edge: number; at: number } | null = null
    let after: { edge: number; at: number } | null = null
    for (const o of others) {
      const oCrossLo = o.box[cross]
      const oCrossHi = o.box[cross] + len(o.box, cross)
      const from = Math.max(crossLo, oCrossLo)
      const to = Math.min(crossHi, oCrossHi)
      if (from > to) continue
      const at = (from + to) / 2

      const oLo = o.box[axis]
      const oHi = o.box[axis] + len(o.box, axis)
      const encloses = oLo + o.pad <= lo && oHi - o.pad >= hi
      const left = oHi + o.pad <= lo ? oHi + o.pad : encloses ? oLo + o.pad : null
      const right = oLo - o.pad >= hi ? oLo - o.pad : encloses ? oHi - o.pad : null
      if (left !== null && (!before || left > before.edge)) before = { edge: left, at }
      if (right !== null && (!after || right < after.edge)) after = { edge: right, at }
    }

    const middle = (crossLo + crossHi) / 2
    gaps.push({ axis, from: before?.edge ?? 0, to: lo, at: before?.at ?? middle, wall: !before })
    gaps.push({ axis, from: hi, to: after?.edge ?? size, at: after?.at ?? middle, wall: !after })
  }
  return gaps.filter((g) => Math.abs(g.to - g.from) >= 0.005)
}

/**
 * Move a parametric shape's frame along with its points. This only works when the frame
 * stays an upright, unflipped box (moves and resizes); otherwise the frame is left alone
 * and `syncGen` drops the recipe because the outline no longer matches it.
 */
function mapFrame(gen: Shape['gen'], f: (p: Pt) => Pt): Shape['gen'] {
  if (!gen) return gen
  const { x, y, w, h } = gen.frame
  const a = f({ x, y })
  const b = f({ x: x + w, y })
  const c = f({ x, y: y + h })
  const eps = 1e-6
  if (Math.abs(a.y - b.y) > eps || Math.abs(a.x - c.x) > eps || b.x - a.x <= eps || c.y - a.y <= eps) return gen
  return { ...gen, frame: { x: a.x, y: a.y, w: b.x - a.x, h: c.y - a.y } }
}

export function mapPoints(s: Shape, f: (p: Pt) => Pt): Shape {
  return {
    ...s,
    gen: mapFrame(s.gen, f),
    turn: s.turn && { ...s.turn, ...f(s.turn) },
    bool: s.bool && { ...s.bool, children: s.bool.children.map((c) => mapPoints(c, f)) },
    contours: s.contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({
        ...n,
        ...f(n),
        in: n.in ? f(n.in) : undefined,
        out: n.out ? f(n.out) : undefined,
      })),
    })),
  }
}

/**
 * Grow or shrink a shape around `c`, keeping its proportions: corner radii, and a cut line
 * or gap, scale with it so it looks the same, only bigger or smaller.
 */
export function scaleAbout(s: Shape, k: number, c: Pt): Shape {
  const moved = mapPoints(s, (p) => ({ x: c.x + (p.x - c.x) * k, y: c.y + (p.y - c.y) * k }))
  const radii = (x: Shape): Shape => ({
    ...x,
    contours: x.contours.map((cc) => ({ ...cc, nodes: cc.nodes.map((n) => ({ ...n, r: n.r * k })) })),
    bool: x.bool && {
      ...x.bool,
      children: x.bool.children.map(radii),
      ...(x.bool.line ? { line: x.bool.line * k } : {}),
      ...(x.bool.gap ? { gap: x.bool.gap * k } : {}),
    },
  })
  return radii(moved)
}

export function snapShapes(shapes: Shape[], step: number): Shape[] {
  const q = (v: number) => Math.round(v / step) * step
  return shapes.map((s) => mapPoints(s, (p) => ({ x: q(p.x), y: q(p.y) })))
}

/** Is `p` inside the polygon `poly`? Even-odd ray casting. */
export function inPolygon(p: Pt, poly: Pt[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/* ---------- Shape factories ---------- */

/** Closed shapes start filled with no stroke; open lines have no inside, so they're stroked. */
export const paintFor = (contours: Contour[]) =>
  contours.every((c) => c.closed) ? { fill: true, stroke: false } : { fill: false, stroke: true }
const shape = (contours: Contour[]): Shape => ({ id: uid(), contours, ...paintFor(contours) })

export function makeRect(b: Box, r = 0): Shape {
  const pts = [
    [b.x, b.y],
    [b.x + b.w, b.y],
    [b.x + b.w, b.y + b.h],
    [b.x, b.y + b.h],
  ]
  return shape([{ closed: true, nodes: pts.map(([x, y]) => ({ x, y, r })) }])
}

export function makeEllipse(b: Box): Shape {
  const rx = b.w / 2
  const ry = b.h / 2
  const cx = b.x + rx
  const cy = b.y + ry
  const kx = rx * KAPPA
  const ky = ry * KAPPA
  return shape([
    {
      closed: true,
      nodes: [
        { x: cx, y: cy - ry, in: { x: cx - kx, y: cy - ry }, out: { x: cx + kx, y: cy - ry }, r: 0 },
        { x: cx + rx, y: cy, in: { x: cx + rx, y: cy - ky }, out: { x: cx + rx, y: cy + ky }, r: 0 },
        { x: cx, y: cy + ry, in: { x: cx + kx, y: cy + ry }, out: { x: cx - kx, y: cy + ry }, r: 0 },
        { x: cx - rx, y: cy, in: { x: cx - rx, y: cy + ky }, out: { x: cx - rx, y: cy - ky }, r: 0 },
      ],
    },
  ])
}

/** Stretch points so their bounds fill the box exactly. */
function fitTo(pts: Pt[], b: Box): Pt[] {
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const x0 = Math.min(...xs)
  const y0 = Math.min(...ys)
  const w = Math.max(...xs) - x0 || 1
  const h = Math.max(...ys) - y0 || 1
  const r = (v: number) => Math.round(v * 1000) / 1000
  return pts.map((p) => ({ x: r(b.x + ((p.x - x0) / w) * b.w), y: r(b.y + ((p.y - y0) / h) * b.h) }))
}

/**
 * A regular polygon with a point at the top, stretched to fill the box: 3 sides is a
 * triangle, 4 a diamond, 6 a hexagon. `inner` turns it into a star with that inner radius.
 */
export function makePolygon(b: Box, sides: number, inner?: number): Shape {
  const n = Math.max(3, Math.round(sides))
  const count = inner ? n * 2 : n
  const pts = Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / count
    const k = inner && i % 2 ? inner : 1
    return { x: Math.cos(a) * k, y: Math.sin(a) * k }
  })
  return shape([{ closed: true, nodes: fitTo(pts, b).map((p) => ({ ...p, r: 0 })) }])
}

/** Inner radius that gives a classic star: straight lines from point to point. */
export const starInner = (points: number) => (points <= 4 ? 0.42 : Math.cos(Math.PI / points * 2) / Math.cos(Math.PI / points))

/* ---------- Transforms ---------- */

/** Turn a point around `c` by `deg` degrees. */
export function rotatePt(p: Pt, c: Pt, deg: number): Pt {
  const a = (deg * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  return { x: c.x + (p.x - c.x) * cos - (p.y - c.y) * sin, y: c.y + (p.x - c.x) * sin + (p.y - c.y) * cos }
}

/**
 * The point a shape turns around: the one it has been turning around already, else the
 * middle of a parametric shape's frame, else the middle of its box. Turning around the
 * box's middle each time drifts, since a turned shape's box has a different middle.
 */
export function pivotOf(s: Shape): Pt {
  if (s.turn) return { x: s.turn.x, y: s.turn.y }
  if (s.gen) return { x: s.gen.frame.x + s.gen.frame.w / 2, y: s.gen.frame.y + s.gen.frame.h / 2 }
  const b = boundsOf([s])
  return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x: 0, y: 0 }
}

/** Where to turn a selection: a single shape around its own pivot, several around their shared middle. */
export function pivotFor(shapes: Shape[]): Pt {
  if (shapes.length === 1) return pivotOf(shapes[0])
  const b = boundsOf(shapes)
  return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : { x: 0, y: 0 }
}

export function rotateShapes(shapes: Shape[], c: Pt, deg: number): Shape[] {
  const a = (deg * Math.PI) / 180
  const cos = Math.cos(a)
  const sin = Math.sin(a)
  // Fine rounding: turning there and back has to land within a hair of the start.
  const r = (v: number) => Math.round(v * 100000) / 100000
  const turn = (p: Pt) => ({ x: r(c.x + (p.x - c.x) * cos - (p.y - c.y) * sin), y: r(c.y + (p.x - c.x) * sin + (p.y - c.y) * cos) })
  const one = (s: Shape): Shape => {
    // Remember the total angle and keep the pivot travelling with the shape.
    const pivot = turn(pivotOf(s))
    const total = Math.round(((s.turn?.angle ?? 0) + deg) * 1000) / 1000
    const turned = {
      ...mapPoints(s, turn),
      bool: s.bool && { ...s.bool, children: s.bool.children.map(one) },
      turn: { angle: total, ...pivot },
    }
    if (!s.gen) return turned
    // A parametric shape turns around the middle of its frame and remembers the angle.
    const f = s.gen.frame
    const mid = turn({ x: f.x + f.w / 2, y: f.y + f.h / 2 })
    return { ...turned, gen: { ...s.gen, angle: s.gen.angle + deg, frame: { x: mid.x - f.w / 2, y: mid.y - f.h / 2, w: f.w, h: f.h } } }
  }
  return shapes.map(one)
}

export function flipShapes(shapes: Shape[], c: Pt, axis: 'x' | 'y'): Shape[] {
  // A mirror image turns the other way, so the remembered angle flips sign too.
  return shapes.map((s) => {
    const m = mapPoints(s, (p) => (axis === 'x' ? { x: 2 * c.x - p.x, y: p.y } : { x: p.x, y: 2 * c.y - p.y }))
    return m.turn ? { ...m, turn: { ...m.turn, angle: -m.turn.angle } } : m
  })
}

/** Slant sideways by an angle, keeping the middle row still: a rectangle becomes a parallelogram. */
export function skewShapes(shapes: Shape[], c: Pt, deg: number): Shape[] {
  const t = Math.tan((deg * Math.PI) / 180)
  const r = (v: number) => Math.round(v * 1000) / 1000
  return shapes.map((s) => mapPoints(s, (p) => ({ x: r(p.x - (p.y - c.y) * t), y: p.y })))
}

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom'

/**
 * Line shapes up against a reference box (the selection's bounds, or the canvas). Each
 * shape moves as a whole; nothing is snapped, so centring can land on quarter steps.
 */
export function alignShapes(shapes: Shape[], how: Align, ref: Box): Shape[] {
  const r = (v: number) => Math.round(v * 1000) / 1000
  return shapes.map((s) => {
    const b = boundsOf([s])
    if (!b) return s
    const dx =
      how === 'left' ? ref.x - b.x : how === 'center' ? ref.x + ref.w / 2 - (b.x + b.w / 2) : how === 'right' ? ref.x + ref.w - (b.x + b.w) : 0
    const dy =
      how === 'top' ? ref.y - b.y : how === 'middle' ? ref.y + ref.h / 2 - (b.y + b.h / 2) : how === 'bottom' ? ref.y + ref.h - (b.y + b.h) : 0
    return dx || dy ? mapPoints(s, (p) => ({ x: r(p.x + dx), y: r(p.y + dy) })) : s
  })
}

/**
 * Move a four-point outline's corners to the middle of each side of its bounds, so a
 * rectangle becomes a rhombus that fills the same box.
 */
export function toDiamond(s: Shape): Shape | null {
  if (s.contours.length !== 1 || !s.contours[0].closed || s.contours[0].nodes.length !== 4) return null
  const b = boundsOf([s])!
  const made = makePolygon(b, 4)
  const r = s.contours[0].nodes[0].r
  return { ...s, contours: [{ closed: true, nodes: made.contours[0].nodes.map((n) => ({ ...n, r })) }] }
}

export function makeLine(a: Pt, b: Pt): Shape {
  return shape([{ closed: false, nodes: [{ ...a, r: 0 }, { ...b, r: 0 }] }])
}

export function makePath(p: Pt): Shape {
  return shape([{ closed: false, nodes: [{ ...p, r: 0 }] }])
}

/* ---------- Removing sides ---------- */

/**
 * Remove some sides (segments) of a contour but keep every point at their ends. Side `i`
 * runs from point i to the next. What's left becomes open paths: one side gone from a
 * closed outline opens it there; more sides split it into pieces. A point with no side
 * left on either end goes too, since a lone point draws nothing.
 */
export function removeSegments(c: Contour, remove: Set<number>): Contour[] {
  const n0 = c.nodes.length
  const count0 = c.closed ? n0 : n0 - 1
  const gone0 = [...remove].filter((i) => i >= 0 && i < count0)
  if (!gone0.length) return [c]
  if (gone0.length >= count0) return []

  // A rounded corner at the end of a removed side would become a loose end and lose its
  // curve. Turn just those corners into real arcs first, so the path ends where the curve
  // meets the removed side and the shape keeps its width. Other corners keep their radius.
  // Only a corner that keeps one of its two sides becomes an end worth curving. A corner
  // whose sides are both removed goes with them, so it mustn't leave a stray arc behind.
  const removedSide = (i: number) => remove.has(i)
  const ends = new Set(
    c.nodes.flatMap((_, j) => {
      const before = c.closed ? (j - 1 + n0) % n0 : j - 1
      const after = j
      const hasBefore = before >= 0
      const hasAfter = after < count0
      if (!hasBefore || !hasAfter) return [] // an open end has no corner to keep
      return removedSide(before) !== removedSide(after) ? [j] : []
    }),
  )
  if ([...ends].some((j) => c.nodes[j].r > 0)) {
    const only = { ...c, nodes: c.nodes.map((p, j) => (ends.has(j) ? p : { ...p, r: 0 })) }
    const { contour, last } = bakeContourMapped(only)
    if (contour.nodes.length !== n0) {
      const t = (v: number) => Math.round(v * 10000) / 10000
      const tp = (q?: Pt) => q && { x: t(q.x), y: t(q.y) }
      const nodes: PathNode[] = contour.nodes.map((p) => ({ ...p, x: t(p.x), y: t(p.y), in: tp(p.in), out: tp(p.out) }))
      c.nodes.forEach((p, j) => {
        if (!ends.has(j)) nodes[last[j]].r = p.r
        // Tag both ends of each kept corner curve, so deleting its other side later
        // removes the curve too instead of stranding it.
        const made = j === 0 ? last[0] + 1 : last[j] - last[j - 1]
        if (ends.has(j) && made === 2) {
          nodes[last[j] - 1].arc = true
          nodes[last[j]].arc = true
        }
      })
      return removeSegments({ closed: c.closed, nodes }, new Set(gone0.map((i) => last[i])))
    }
  }

  const n = n0
  const count = count0
  const gone = gone0
  // A closed outline is walked from just after a removed side, so no run wraps the seam.
  const start = c.closed ? (gone[0] + 1) % n : 0
  const runs: PathNode[][] = []
  let run: PathNode[] = []
  for (let k = 0; k < count; k++) {
    const i = (start + k) % n
    const a = c.nodes[i]
    const b = c.nodes[(i + 1) % n]
    if (remove.has(i)) {
      if (run.length) runs.push(run)
      run = []
      continue
    }
    if (!run.length) run.push({ ...a, in: undefined })
    run.push(b)
  }
  if (run.length) runs.push(run)
  // A kept corner curve whose last side has now gone too is just a stray arc: drop it.
  const lone = (r: PathNode[]) => r.length === 2 && r[0].arc && r[1].arc
  return runs.filter((r) => !lone(r)).map((nodes) => {
    const last = nodes.length - 1
    return { closed: false, nodes: nodes.map((p, j) => (j === last ? { ...p, out: undefined } : p)) }
  })
}

/** Open a path at one point: a closed outline gets two ends there, an open one splits in two. */
export function openAt(c: Contour, i: number): Contour[] {
  const n = c.nodes.length
  if (c.closed) {
    const order = [...c.nodes.slice(i), ...c.nodes.slice(0, i), c.nodes[i]]
    const last = order.length - 1
    return [{ closed: false, nodes: order.map((p, j) => (j === 0 ? { ...p, in: undefined } : j === last ? { ...p, out: undefined } : p)) }]
  }
  if (i <= 0 || i >= n - 1) return [c]
  return [
    { closed: false, nodes: [...c.nodes.slice(0, i), { ...c.nodes[i], out: undefined }] },
    { closed: false, nodes: [{ ...c.nodes[i], in: undefined }, ...c.nodes.slice(i + 1)] },
  ]
}

/* ---------- Connecting ends ---------- */

export type EndRef = { shape: string; c: number; atStart: boolean }

export function reverseContour(c: Contour): Contour {
  return {
    closed: c.closed,
    nodes: [...c.nodes].reverse().map((n) => ({ ...n, in: n.out, out: n.in })),
  }
}

function fuse(a: PathNode[], b: PathNode[]): PathNode[] {
  const tail = a[a.length - 1]
  if (dist(tail, b[0]) > 0.01) return [...a, ...b]
  return [...a.slice(0, -1), { ...tail, out: b[0].out }, ...b.slice(1)]
}

function closeContour(c: Contour): Contour {
  const ns = c.nodes
  const first = ns[0]
  const last = ns[ns.length - 1]
  if (ns.length > 2 && dist(first, last) <= 0.01)
    return { closed: true, nodes: [{ ...first, in: last.in }, ...ns.slice(1, -1)] }
  return { closed: true, nodes: ns }
}

/** Join two open ends. Two ends of one contour close it. */
export function joinEnds(shapes: Shape[], a: EndRef, b: EndRef): Shape[] {
  const sa = shapes.find((s) => s.id === a.shape)
  const sb = shapes.find((s) => s.id === b.shape)
  if (!sa || !sb) return shapes
  if (a.shape === b.shape && a.c === b.c) {
    return shapes.map((s) =>
      s.id === a.shape ? { ...s, contours: s.contours.map((c, i) => (i === a.c ? closeContour(c) : c)) } : s,
    )
  }
  const head = a.atStart ? reverseContour(sa.contours[a.c]) : sa.contours[a.c]
  const tail = b.atStart ? sb.contours[b.c] : reverseContour(sb.contours[b.c])
  const merged: Contour = { closed: false, nodes: fuse(head.nodes, tail.nodes) }
  const keep = sa.contours.map((c, i) => (i === a.c ? merged : c)).filter((_, i) => !(a.shape === b.shape && i === b.c))
  const extra = a.shape === b.shape ? [] : sb.contours.filter((_, i) => i !== b.c)
  return shapes
    .filter((s) => s.id !== b.shape || a.shape === b.shape)
    .map((s) => (s.id === a.shape ? { ...s, contours: [...keep, ...extra] } : s))
}

/* ---------- Node editing ---------- */

export type Hit = { c: number; seg: number; t: number; d: number }

export function nearestOnShape(s: Shape, p: Pt): Hit | null {
  let best: Hit | null = null
  s.contours.forEach((c, ci) =>
    contourSegs(c).forEach((g, si) => {
      for (let i = 0; i <= 32; i++) {
        const t = i / 32
        const d = dist(pointAt(g, t), p)
        if (!best || d < best.d) best = { c: ci, seg: si, t, d }
      }
    }),
  )
  return best
}

/** The point a hit from `nearestOnShape` refers to. */
export function pointOnShape(s: Shape, h: Hit): Pt {
  return pointAt(contourSegs(s.contours[h.c])[h.seg], h.t)
}

/**
 * Bend one side so the spot grabbed at `t` follows the cursor by `delta`.
 * A straight side becomes a curve; a curved side changes its curve.
 */
export function bendSegment(c: Contour, segIndex: number, t: number, delta: Pt): Contour {
  const n = c.nodes.length
  const bIndex = (segIndex + 1) % n
  const a = c.nodes[segIndex]
  const b = c.nodes[bIndex]
  const g = segOf(a, b)
  const c1 = g.line ? lerp(g.p0, g.p1, 1 / 3) : g.c1
  const c2 = g.line ? lerp(g.p0, g.p1, 2 / 3) : g.c2
  // Moving both handles by v moves the point at t by 3t(1-t)·v.
  const tt = Math.min(0.85, Math.max(0.15, t))
  const v = mul(delta, 1 / (3 * tt * (1 - tt)))
  const nodes = [...c.nodes]
  nodes[segIndex] = { ...a, out: add(c1, v) }
  nodes[bIndex] = { ...nodes[bIndex], in: add(c2, v) }
  return { ...c, nodes }
}

/** Points along every outline of a shape, rounded corners included. */
export function sampleShape(s: Shape, perSeg = 48): Pt[] {
  const pts: Pt[] = []
  for (const c of s.contours)
    for (const g of contourSegs(bakeContour(c)))
      for (let i = 0; i < perSeg; i++) pts.push(pointAt(g, i / perSeg))
  return pts
}

export function insertNode(c: Contour, segIndex: number, t: number): Contour {
  const n = c.nodes.length
  const a = c.nodes[segIndex]
  const bIndex = (segIndex + 1) % n
  const b = c.nodes[bIndex]
  const g = segOf(a, b)
  const [l, r] = splitSeg(g, t)
  const nodes = [...c.nodes]
  if (g.line) {
    nodes.splice(segIndex + 1, 0, { ...xy(r.p0), r: 0 })
    return { ...c, nodes }
  }
  nodes[segIndex] = { ...a, out: l.c1 }
  nodes[bIndex] = { ...b, in: r.c2 }
  nodes.splice(segIndex + 1, 0, { ...xy(r.p0), in: l.c2, out: r.c1, r: 0 })
  return { ...c, nodes }
}

/** Curved points become sharp. Sharp points get smooth handles from their neighbours. */
export function toggleSmooth(c: Contour, i: number): Contour {
  const n = c.nodes.length
  const node = c.nodes[i]
  let next: PathNode
  if (node.in || node.out) {
    next = { x: node.x, y: node.y, r: node.r }
  } else {
    const prev = c.closed || i > 0 ? c.nodes[(i - 1 + n) % n] : undefined
    const after = c.closed || i < n - 1 ? c.nodes[(i + 1) % n] : undefined
    const dir = norm(sub(after ?? node, prev ?? node))
    next = {
      x: node.x,
      y: node.y,
      r: 0,
      in: prev ? sub(node, mul(dir, dist(node, prev) / 3)) : undefined,
      out: after ? add(node, mul(dir, dist(node, after) / 3)) : undefined,
    }
  }
  return { ...c, nodes: c.nodes.map((x, k) => (k === i ? next : x)) }
}

/** Remove the sides named by keys "shape:contour:side"; shapes left with nothing go. */
export function removeSides(shapes: Shape[], keys: string[]): Shape[] {
  const want = new Map<string, Set<number>>()
  for (const k of keys) {
    const [id, c, i] = k.split(':')
    const key = `${id}:${c}`
    if (!want.has(key)) want.set(key, new Set())
    want.get(key)!.add(Number(i))
  }
  return shapes
    .map((s) => ({ ...s, contours: s.contours.flatMap((c, ci) => (want.has(`${s.id}:${ci}`) ? removeSegments(c, want.get(`${s.id}:${ci}`)!) : [c])) }))
    .filter((s) => s.contours.length)
}

/* ---------- Strokes on the outside only ---------- */

function inside(p: Pt, poly: Pt[]): boolean {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]
    const b = poly[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}

/**
 * Which outlines of a shape are holes: closed outlines sitting inside an odd number of the
 * shape's other closed outlines (the same rule as the even-odd fill that draws them).
 */
export function holesOf(s: Shape): boolean[] {
  const polys = s.contours.map((c) => (c.closed ? sampleShape({ ...s, contours: [c] }, 12) : []))
  return s.contours.map((c, i) => {
    if (!c.closed || !polys[i].length) return false
    const p = polys[i][0]
    const count = polys.filter((q, j) => j !== i && q.length > 2 && inside(p, q)).length
    return count % 2 === 1
  })
}

/**
 * The outlines a shape's stroke is drawn on. A filled shape strokes only its outer edges, so
 * a hole cut into it shows at the size it was cut instead of being narrowed by the stroke.
 * Unfilled shapes and lines stroke every outline.
 */
export function strokeD(s: Shape): string {
  if (!s.fill) return shapeD(s)
  const holes = holesOf(s)
  return s.contours.filter((_, i) => !holes[i]).map(contourD).join('')
}

/* ---------- Mirror editing ---------- */

/** 'x' mirrors left ↔ right across a vertical line; 'y' mirrors top ↕ bottom. */
export type MirrorAxis = 'x' | 'y'
export type Mirror = { axis: MirrorAxis; at: number; pairs: Map<string, string> }

const flipPt = (p: Pt, axis: MirrorAxis, at: number): Pt => (axis === 'x' ? { x: 2 * at - p.x, y: p.y } : { x: p.x, y: 2 * at - p.y })

/** Twice the signed area: tells which way round a contour runs. */
function turning(c: Contour): number {
  let a = 0
  c.nodes.forEach((n, i) => {
    const m = c.nodes[(i + 1) % c.nodes.length]
    a += n.x * m.y - m.x * n.y
  })
  return a
}

/**
 * Pair each point of a shape with the point mirrored across the middle of the shape, so an
 * edit to one can be copied to the other. Points that are only nearly mirrored (within `tol`)
 * still pair up, which is what lets the mirror tidy up hand-placed points. A point on the
 * line pairs with itself.
 */
export function mirrorPairs(s: Shape, axis: MirrorAxis, tol = 0.5, line?: number): Mirror | null {
  const b = boundsOf([s])
  if (!b) return null
  const at = line ?? (axis === 'x' ? b.x + b.w / 2 : b.y + b.h / 2)
  const pts = s.contours.flatMap((c, ci) => c.nodes.map((n, ni) => ({ key: `${ci}:${ni}`, n })))
  const options: { a: string; b: string; d: number }[] = []
  for (const p of pts) {
    const f = flipPt(p.n, axis, at)
    for (const q of pts) {
      const d = dist(f, q.n)
      if (d <= tol) options.push({ a: p.key, b: q.key, d })
    }
  }
  options.sort((x, y) => x.d - y.d)
  const pairs = new Map<string, string>()
  for (const o of options) {
    if (pairs.has(o.a) || pairs.has(o.b)) continue
    pairs.set(o.a, o.b)
    pairs.set(o.b, o.a)
  }
  return pairs.size ? { axis, at, pairs } : null
}

/** The node `n` as it should look in its partner's place. */
function mirroredNode(n: PathNode, axis: MirrorAxis, at: number, swap: boolean, keep: PathNode): PathNode {
  const f = (p?: Pt) => (p ? flipPt(p, axis, at) : undefined)
  const p = flipPt(n, axis, at)
  // Mirroring reverses which way a path runs, so the handles trade places unless the
  // partner's contour already runs the other way.
  return { ...keep, x: p.x, y: p.y, in: f(swap ? n.out : n.in), out: f(swap ? n.in : n.out), r: n.r }
}

/** A point on the mirror line: put it exactly on the line, with handles mirroring each other. */
function onLine(n: PathNode, axis: MirrorAxis, at: number, lead: 'in' | 'out'): PathNode {
  const p = axis === 'x' ? { x: at, y: n.y } : { x: n.x, y: at }
  const dx = p.x - n.x
  const dy = p.y - n.y
  const lh = n[lead] && { x: n[lead]!.x + dx, y: n[lead]!.y + dy }
  const other = lead === 'in' ? 'out' : 'in'
  return { ...n, ...p, [lead]: lh, [other]: lh ? flipPt(lh, axis, at) : n[other] && { x: n[other]!.x + dx, y: n[other]!.y + dy } }
}

/**
 * Copy an edit across the mirror: every point that changed from `before` to `after` sets its
 * partner to match. If both points of a pair changed (both were dragged), they're left alone.
 */
export function applyMirror(before: Shape, after: Shape, m: Mirror): Shape {
  const get = (s: Shape, key: string) => {
    const [ci, ni] = key.split(':').map(Number)
    return s.contours[ci]?.nodes[ni]
  }
  const same = (a?: Pt, b?: Pt) => (!a && !b) || (!!a && !!b && a.x === b.x && a.y === b.y)
  const changed = (key: string) => {
    const a = get(before, key)
    const b = get(after, key)
    return !a || !b || !same(a, b) || !same(a.in, b.in) || !same(a.out, b.out) || a.r !== b.r
  }
  const contours = after.contours.map((c) => ({ ...c, nodes: [...c.nodes] }))
  for (const [key, partner] of m.pairs) {
    if (!changed(key)) continue
    const n = get(after, key)!
    const [ci, ni] = key.split(':').map(Number)
    if (partner === key) {
      const prev = get(before, key)!
      contours[ci].nodes[ni] = onLine(n, m.axis, m.at, !same(prev.in, n.in) ? 'in' : 'out')
      continue
    }
    if (changed(partner)) continue
    const [pc, pn] = partner.split(':').map(Number)
    const swap = ci === pc || Math.sign(turning(after.contours[ci])) === Math.sign(turning(after.contours[pc]))
    contours[pc].nodes[pn] = mirroredNode(n, m.axis, m.at, swap, contours[pc].nodes[pn])
  }
  return { ...after, contours }
}

/**
 * Make a shape exactly symmetric: one half (left or top for 'low') is kept and copied onto the other
 * half, and points on the middle line are put on it. Points with no partner are left as they are.
 */
export function symmetrize(s: Shape, axis: MirrorAxis, tol = 0.5, keep: 'low' | 'high' = 'low', line?: number): Shape {
  const m = mirrorPairs(s, axis, tol, line)
  if (!m) return s
  const contours = s.contours.map((c) => ({ ...c, nodes: [...c.nodes] }))
  const coord = (p: Pt) => (axis === 'x' ? p.x : p.y)
  for (const [key, partner] of m.pairs) {
    const [ci, ni] = key.split(':').map(Number)
    const n = s.contours[ci].nodes[ni]
    if (partner === key) {
      contours[ci].nodes[ni] = onLine(n, axis, m.at, 'out')
      continue
    }
    if (keep === 'low' ? coord(n) > m.at : coord(n) < m.at) continue // the kept half writes to this side
    const [pc, pn] = partner.split(':').map(Number)
    if (coord(n) === m.at && coord(s.contours[pc].nodes[pn]) === m.at && key > partner) continue
    const swap = ci === pc || Math.sign(turning(s.contours[ci])) === Math.sign(turning(s.contours[pc]))
    contours[pc].nodes[pn] = mirroredNode(n, axis, m.at, swap, contours[pc].nodes[pn])
  }
  const { gen: _g, ...rest } = s
  return { ...rest, contours }
}

/**
 * Where to put the mirror line for a shape: the middle of the canvas when the shape spans
 * it (icons are usually built around it), otherwise the middle of the shape.
 */
export function mirrorLine(s: Shape, axis: MirrorAxis, size: number): number {
  const b = boundsOf([s])
  if (!b) return size / 2
  const lo = axis === 'x' ? b.x : b.y
  const len = axis === 'x' ? b.w : b.h
  return lo < size / 2 && lo + len > size / 2 ? size / 2 : Math.round((lo + len / 2) * 1000) / 1000
}
