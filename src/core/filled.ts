import { combine, outlineStroke } from './boolean'
import { boundsOf, dist, sampleShape, type Box } from './geometry'
import { uid, type PathNode, type Pt, type Shape } from './model'
import { rasterize } from './render'

/**
 * Outline drawings turned into filled ones the way a designer would: the outer edge becomes
 * a solid silhouette and the lines inside it become cut-outs, so the detail stays as negative
 * space instead of disappearing into a blob.
 */

/** The narrowest cut-out or gap that stays open at real size: 1.5 px at 24, never under the stroke. */
export const cutWidth = (size: number, strokeWidth: number) => Math.max((1.5 * size) / 24, strokeWidth)

// A closed shape whose bigger side is under this many strokes is a dot: it stays ink.
const DOT = 3

const isClosed = (s: Shape) => s.contours.length > 0 && s.contours.every((c) => c.closed)
const isDot = (s: Shape, stroke: number) => {
  const b = boundsOf([s])
  return !!b && Math.max(b.w, b.h) <= stroke * DOT
}
const within = (a: Box, b: Box, eps = 0.01) => a.x >= b.x - eps && a.y >= b.y - eps && a.x + a.w <= b.x + b.w + eps && a.y + a.h <= b.y + b.h + eps
const ends = (s: Shape) => s.contours.flatMap((c) => (c.closed || c.nodes.length < 2 ? [] : [c.nodes[0], c.nodes[c.nodes.length - 1]]))

/** How far a point is from a shape's outline (its centre line), roughly. */
function gapTo(p: { x: number; y: number }, s: Shape): number {
  let best = Infinity
  for (const q of sampleShape(s, 24)) best = Math.min(best, dist(p, q))
  return best
}

/** Stretch a line's open ends that stop on another shape's outline by `by`, so a cut along it runs out through the ink. */
function reachEdges(s: Shape, around: Shape[], by: number): Shape {
  const moved = (n: PathNode, toward: { x: number; y: number }, handle: 'in' | 'out'): PathNode => {
    const len = dist(n, toward)
    if (len < 1e-6 || !around.some((o) => gapTo(n, o) <= by)) return n
    const dx = ((n.x - toward.x) / len) * by
    const dy = ((n.y - toward.y) / len) * by
    const h = n[handle]
    return { ...n, x: n.x + dx, y: n.y + dy, ...(h ? { [handle]: { x: h.x + dx, y: h.y + dy } } : {}) }
  }
  return {
    ...s,
    contours: s.contours.map((c) => {
      if (c.closed || c.nodes.length < 2) return c
      const n = c.nodes.slice()
      const last = n.length - 1
      const off = (h: Pt | undefined, at: PathNode) => (h && dist(h, at) > 1e-6 ? h : undefined)
      n[0] = moved(n[0], off(n[0].out, n[0]) ?? n[1], 'out')
      n[last] = moved(n[last], off(n[last].in, n[last]) ?? n[last - 1], 'in')
      return { ...c, nodes: n }
    }),
  }
}

/** The area a shape would hold if its outline were closed. */
function enclosed(s: Shape): number {
  const pts = sampleShape(s, 12)
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p.x * q.y - q.x * p.y
  }
  return Math.abs(a) / 2
}

type Part = { s: Shape; box: Box; solid: boolean; dot: boolean; depth: number }

/**
 * Sort a drawing into parts. Closed shapes (and open ones whose both ends meet other ink,
 * like a roof on a house or a speech bubble's tail) are solids; a solid sitting inside an
 * odd number of other solids is a hole, inside an even number it's solid again. Lines and
 * dots inside a solid are detail to cut out.
 */
function partsOf(shapes: Shape[], stroke: number): Part[] {
  const near = stroke * 1.5
  const parts = shapes.map((s): Part => {
    const box = boundsOf([s])!
    // A straight line closed up has no inside, so it stays a line (a divider to cut out).
    const closesUp =
      !isClosed(s) && ends(s).length === 2 && enclosed(s) > stroke * stroke && ends(s).every((p) => shapes.some((o) => o !== s && gapTo(p, o) <= near))
    const dot = isClosed(s) && isDot(s, stroke)
    const solid = (isClosed(s) || closesUp) && !dot
    return { s: closesUp ? { ...s, contours: s.contours.map((c) => ({ ...c, closed: true })) } : s, box, solid, dot: dot || (s.fill && !s.stroke), depth: 0 }
  })
  const area = (b: Box) => b.w * b.h
  for (const p of parts)
    p.depth = parts.filter((o) => o !== p && o.solid && area(o.box) > area(p.box) + 0.01 && within(p.box, o.box)).length
  return parts
}

/** Whether an outline drawing has lines or shapes inside its outer shapes: detail a filled version must keep. */
export function innerDetail(shapes: Shape[], stroke: number): number {
  const visible = shapes.filter((s) => !s.hidden && (s.fill || s.stroke) && boundsOf([s]))
  return partsOf(visible, stroke).filter((p) => p.depth > 0).length
}

const solidOf = (s: Shape, width: number) => outlineStroke({ ...s, fill: true, stroke: true }, width)
const inkOf = (s: Shape, width: number) => (s.stroke ? outlineStroke(s, width) : { ...s, fill: true })

function unite(list: Shape[]): Shape | null {
  const pieces = list.filter(Boolean)
  if (!pieces.length) return null
  return pieces.length === 1 ? pieces[0] : combine(pieces.map((p) => ({ ...p, fill: true, stroke: false })), 'unite')
}

function cut(base: Shape | null, cutters: Shape[]): Shape | null {
  if (!base || !cutters.length) return base
  const all = unite(cutters)
  return all ? combine([{ ...base, fill: true, stroke: false }, all], 'subtract') : base
}

/**
 * Turn an outline drawing into a filled one: one solid shape with its detail cut out.
 * Shapes already filled with no stroke, and hidden shapes, are kept as they are. Returns the
 * input untouched when nothing in it is an outline.
 */
export function toFilled(shapes: Shape[], size: number, stroke: number): { shapes: Shape[]; changed: boolean; plain: number } {
  const hidden = shapes.filter((s) => s.hidden)
  const visible = shapes.filter((s) => !s.hidden && (s.fill || s.stroke) && boundsOf([s]))
  if (!visible.some((s) => s.stroke && !s.fill)) return { shapes, changed: false, plain: 0 }
  const g = cutWidth(size, stroke)
  const parts = partsOf(visible, stroke)
  const deepest = Math.max(0, ...parts.map((p) => p.depth))

  // The silhouette: every top-level solid filled out to its outer edge, plus top-level lines and
  // dots. Separate objects that overlap (two pages, a hand on a boulder) keep a gap round the
  // one in front, so each still reads; lines and closed-up paths (a roof, a tail) join on.
  let objects: Shape | null = null
  const attached: Shape[] = []
  for (const p of parts.filter((p) => p.depth === 0)) {
    const filledAlready = p.s.fill && !p.s.stroke
    const piece = filledAlready ? p.s : p.solid ? solidOf(p.s, stroke) : inkOf(p.s, stroke)
    if (!piece) continue
    const object = filledAlready ? !isDot(p.s, stroke) : p.solid && isClosed(p.s)
    if (!object) {
      attached.push(piece)
      continue
    }
    if (objects) {
      const grown = outlineStroke({ ...piece, fill: true, stroke: true }, g * 2)
      objects = grown ? cut(objects, [grown]) : objects
    }
    objects = objects ? unite([objects, piece]) : piece
  }
  let made = unite([objects, ...attached].filter((s): s is Shape => !!s))
  // Then, level by level: inside a solid, holes and lines are cut out and dots get a gap round
  // them; inside a hole, it's the other way round and they're drawn back in.
  for (let d = 1; d <= deepest; d++) {
    const level = parts.filter((p) => p.depth === d)
    const inSolid = d % 2 === 1
    const cuts: Shape[] = []
    const adds: Shape[] = []
    for (const p of level) {
      if (p.dot) {
        const ink = inkOf(p.s, stroke)
        if (!ink) continue
        if (inSolid) {
          const ring = outlineStroke({ ...ink, fill: true, stroke: true }, g * 2)
          if (ring) cuts.push(ring)
        }
        adds.push(ink)
      } else if (p.solid) {
        const area = inSolid ? solidOf(p.s, stroke) : { ...p.s, fill: true, stroke: false }
        if (area) (inSolid ? cuts : adds).push(area)
      } else {
        // A line that ends on the outer edge is cut right through it, not stopped short of it.
        const line = inSolid ? reachEdges(p.s, parts.filter((o) => o.solid && o.depth < d).map((o) => o.s), stroke) : p.s
        const band = outlineStroke({ ...line, fill: false, stroke: true }, inSolid ? g : stroke)
        if (band) (inSolid ? cuts : adds).push(band)
      }
    }
    made = cut(made, cuts)
    if (adds.length) made = unite([made, ...adds].filter((s): s is Shape => !!s))
  }
  if (!made) return { shapes, changed: false, plain: 0 }
  // Outer shapes with nothing inside them fill in solid; a lens or a ring may read better kept open.
  const plain = parts.filter((p) => p.depth === 0 && p.solid && p.s.stroke && !p.s.fill && !parts.some((o) => o.depth === 1 && within(o.box, p.box))).length
  const kept = shapes.filter((s) => !s.hidden && !visible.includes(s))
  return { shapes: [{ id: uid(), contours: made.contours, fill: true, stroke: false }, ...kept, ...hidden], changed: true, plain }
}

/**
 * How much cut-out detail a drawing shows, in square pixels at its size: counters enclosed
 * by ink, plus notches and gaps narrow enough that a designer reads them as cuts rather than
 * empty space. A plain filled blob scores close to nothing.
 */
export function cutouts(shapes: Shape[], size: number, stroke: number): number {
  const scale = Math.max(1, Math.round(48 / size))
  const r = rasterize(shapes.filter((s) => !s.hidden), size, stroke, scale, 1)
  const { w, h } = r
  const ink = new Uint8Array(w * h)
  for (let i = 0; i < ink.length; i++) ink[i] = r.ink[i] > 127 ? 1 : 0
  // Counters: blank pixels the outside can't reach.
  const out = new Uint8Array(w * h)
  const stack: number[] = []
  for (let x = 0; x < w; x++) stack.push(x, (h - 1) * w + x)
  for (let y = 0; y < h; y++) stack.push(y * w, y * w + w - 1)
  while (stack.length) {
    const i = stack.pop()!
    if (out[i] || ink[i]) continue
    out[i] = 1
    const x = i % w
    if (x > 0) stack.push(i - 1)
    if (x < w - 1) stack.push(i + 1)
    if (i >= w) stack.push(i - w)
    if (i < w * (h - 1)) stack.push(i + w)
  }
  // Narrow cuts open to the outside: what closing the ink (grow, then shrink) fills in.
  const rad = Math.round(((3.5 * size) / 24) * scale)
  const disc: [number, number][] = []
  for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) if (dx * dx + dy * dy <= rad * rad) disc.push([dx, dy])
  const morph = (src: Uint8Array, grow: boolean) => {
    const dst = new Uint8Array(w * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let hit = !grow
        for (const [dx, dy] of disc) {
          const xx = x + dx
          const yy = y + dy
          const v = xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : src[yy * w + xx]
          if (grow ? v : !v) {
            hit = grow
            break
          }
        }
        dst[y * w + x] = hit ? 1 : 0
      }
    return dst
  }
  const closed = morph(morph(ink, true), false)
  let n = 0
  for (let i = 0; i < ink.length; i++) if (!ink[i] && (closed[i] || !out[i])) n++
  return n / (scale * scale)
}

/** How many separate pieces of ink a drawing has, leaving out crumbs under half a pixel. */
export function pieces(shapes: Shape[], size: number, stroke: number): number {
  const scale = Math.max(2, Math.round(96 / size))
  const r = rasterize(shapes.filter((s) => !s.hidden), size, stroke, scale, 1)
  const { w, h } = r
  const seen = new Uint8Array(w * h)
  const min = (scale * scale) / 2
  let n = 0
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || r.ink[start] <= 127) continue
    let count = 0
    const stack = [start]
    seen[start] = 1
    while (stack.length) {
      const i = stack.pop()!
      count++
      const x = i % w
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
        if (j < 0 || j >= w * h || seen[j] || r.ink[j] <= 127) continue
        seen[j] = 1
        stack.push(j)
      }
    }
    if (count >= min) n++
  }
  return n
}

/** Below this much cut-out area (square px at 24, scaled by size) a filled drawing reads as a blob. */
export const blobLimit = (size: number) => 6 * (size / 24) ** 2

/** Whether a drawing has detail a filled version should keep: inner lines in an outline, cut-outs in a filled one. */
export function hasDetail(shapes: Shape[], size: number, stroke: number): boolean {
  const visible = shapes.filter((s) => !s.hidden)
  if (visible.some((s) => s.stroke && !s.fill)) return innerDetail(visible, stroke) > 0
  return cutouts(visible, size, stroke) >= blobLimit(size)
}

/**
 * A filled draft that lost the detail its source had: a solid with no cut-outs where the
 * drawing it came from had lines or counters inside. Null when it's fine.
 */
export function blobCheck(source: Shape[], draft: Shape[], size: number, stroke: number): string | null {
  if (!source.some((s) => !s.hidden)) return null
  const g = Math.round(cutWidth(size, stroke) * 4) / 4
  if (hasDetail(source, size, stroke) && cutouts(draft, size, stroke) < blobLimit(size))
    return `This is a filled blob: the solid has no cut-out detail, but the drawing it came from has detail inside. Keep the silhouette and cut that detail out of it as gaps and counters at least ${g} px wide (combine with "subtract").`
  // A filled source whose parts stand apart (an arm with a gap round it against a boulder)
  // has to keep them apart: fused parts stop reading as separate things.
  const filledSource = !source.some((s) => !s.hidden && s.stroke && !s.fill)
  if (filledSource) {
    const was = pieces(source, size, stroke)
    const now = pieces(draft, size, stroke)
    if (was > 1 && now < was)
      return `Parts that stood apart now touch: the original had ${was} separate pieces of ink and this has ${now}. Keep a gap of at least ${Math.max(1, Math.round(((size / 24) * 4)) / 4)} px where parts meet (an arm against what it pushes, a head above the body) with the separate op.`
  }
  return null
}
