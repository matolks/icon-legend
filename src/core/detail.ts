import { combine, outlineStroke } from './boolean'
import { contourD } from './geometry'
import type { Contour, PathNode, Pt, Shape } from './model'
import { flattenD } from './render'

/**
 * Detail tools: geometry the app draws exactly, so Claude asks for "a wavy top edge, 3 waves,
 * 0.4 deep" or "grow by 0.5" instead of writing the path numbers itself. Models are good at
 * saying what a part needs and bad at writing exact coordinates, so this is where fine detail,
 * like a lettuce edge or the gap between layers, comes from.
 */

export type Side = 'top' | 'bottom' | 'left' | 'right' | 'all'

const r3 = (v: number) => Math.round(v * 1000) / 1000

/** Points along a contour, evenly spaced about `step` apart (the last joins the first when closed). */
function resample(c: Contour, step: number): Pt[] {
  const poly = flattenD(contourD(c), 0.02)[0]
  if (!poly) return []
  const pts = c.closed ? [...poly.pts, poly.pts[0]] : poly.pts
  const out: Pt[] = [pts[0]]
  let carry = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const len = Math.hypot(b.x - a.x, b.y - a.y)
    let t = step - carry
    while (t <= len) {
      out.push({ x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len })
      t += step
    }
    carry = len - (t - step)
  }
  if (c.closed) {
    // Don't end on a point sitting on top of the first.
    const last = out[out.length - 1]
    if (Math.hypot(last.x - out[0].x, last.y - out[0].y) < step / 2) out.pop()
  } else out.push(pts[pts.length - 1])
  return out
}

/** Smooth nodes through points (Catmull-Rom as cubic handles). */
function smooth(pts: Pt[], closed: boolean): Contour {
  const n = pts.length
  const at = (i: number) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))])
  const nodes: PathNode[] = pts.map((p, i) => {
    const a = at(i - 1)
    const b = at(i + 1)
    const tx = (b.x - a.x) / 6
    const ty = (b.y - a.y) / 6
    const ends = !closed && (i === 0 || i === n - 1)
    return ends
      ? { x: r3(p.x), y: r3(p.y), r: 0 }
      : { x: r3(p.x), y: r3(p.y), r: 0, in: { x: r3(p.x - tx), y: r3(p.y - ty) }, out: { x: r3(p.x + tx), y: r3(p.y + ty) } }
  })
  return { closed, nodes }
}

const signedArea = (pts: Pt[]) => pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p.x * q.y - q.x * p.y }, 0) / 2

/** Is an outward normal pointing to this side? */
const facing = (n: Pt, side: Side) =>
  side === 'all' || (side === 'top' && n.y < -0.5) || (side === 'bottom' && n.y > 0.5) || (side === 'left' && n.x < -0.5) || (side === 'right' && n.x > 0.5)

/**
 * Make one side of a shape's outline wavy, like a lettuce leaf or a cloud's top: `waves` bumps
 * along that stretch, each `depth` px out and in. The stretch eases in and out, so it joins the
 * rest of the outline without a step. Works on the shape's largest outline; an open line waves
 * along its whole length.
 */
export function wavyEdge(s: Shape, { side = 'all', waves = 3, depth = 0.5 }: { side?: Side; waves?: number; depth?: number }): Shape {
  if (!(waves > 0) || !(depth > 0)) throw new Error('waves and depth must be above 0')
  // The largest closed contour, or the first open one.
  const scored = s.contours.map((c, i) => ({ i, c, pts: resample(c, 0.05) }))
  const main = scored.filter((x) => x.pts.length > 2).sort((a, b) => Math.abs(signedArea(b.pts)) - Math.abs(signedArea(a.pts)))[0]
  if (!main) throw new Error('the shape has no edge to make wavy')
  const { c, pts } = main
  const n = pts.length
  // Outward normals: for a closed contour from its winding, for an open one to the left.
  const turn = c.closed ? Math.sign(signedArea(pts)) || 1 : 1
  const normal = (i: number): Pt => {
    const a = pts[c.closed ? (i - 1 + n) % n : Math.max(0, i - 1)]
    const b = pts[c.closed ? (i + 1) % n : Math.min(n - 1, i + 1)]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy) || 1
    // With y down, a positive (clockwise on screen) area has its outside to the left of travel.
    return { x: (dy / len) * turn, y: (-dx / len) * turn }
  }
  const on = pts.map((_, i) => facing(normal(i), side))
  // The stretch to wave: the longest run of points facing that side (round the end if closed).
  let best = { start: 0, len: 0 }
  if (on.every(Boolean)) best = { start: 0, len: n }
  else
    for (let i = 0; i < n; i++) {
      const before = c.closed ? on[(i - 1 + n) % n] : i > 0 && on[i - 1]
      if (!on[i] || before) continue
      let len = 0
      while (len < n && on[(i + len) % n] && (c.closed || i + len < n)) len++
      if (len > best.len) best = { start: i, len }
    }
  if (best.len < 3) throw new Error(`the shape has no ${side} edge to make wavy`)
  // Arc length along the stretch, for even waves.
  const idx = Array.from({ length: best.len }, (_, k) => (best.start + k) % n)
  const dist = [0]
  for (let k = 1; k < idx.length; k++) dist.push(dist[k - 1] + Math.hypot(pts[idx[k]].x - pts[idx[k - 1]].x, pts[idx[k]].y - pts[idx[k - 1]].y))
  const total = dist[dist.length - 1] || 1
  const moved = pts.slice()
  idx.forEach((i, k) => {
    const t = dist[k] / total
    // Eased at both ends, so the wave starts and stops flat.
    const ease = Math.sin(Math.PI * t) ** 0.5
    const d = depth * Math.sin(2 * Math.PI * waves * t) * ease
    const nm = normal(i)
    moved[i] = { x: pts[i].x + nm.x * d, y: pts[i].y + nm.y * d }
  })
  // About 6 points a wave is plenty for smooth curves; fewer nodes keep the shape editable.
  const keepEvery = Math.max(1, Math.floor(total / waves / 8 / 0.05))
  const thin = moved.filter((_, i) => i % keepEvery === 0 || (!c.closed && i === n - 1))
  const next = smooth(thin, c.closed)
  return { ...s, gen: undefined, bool: undefined, contours: s.contours.map((x, i) => (i === main.i ? next : x)) }
}

/** The ink of a shape as a filled solid: a stroked line becomes its outline. */
export function inkSolid(s: Shape, strokeWidth: number): Shape | null {
  if (s.stroke && !s.fill) return outlineStroke(s, strokeWidth)
  if (s.stroke && s.fill) return combine([{ ...s, stroke: false }, outlineStroke(s, strokeWidth) ?? { ...s, stroke: false }], 'unite')
  return { ...s, fill: true, stroke: false }
}

/** Grow (by > 0) or shrink (by < 0) a shape's ink by `by` px all round. Comes back filled. */
export function offsetShape(s: Shape, by: number, strokeWidth: number): Shape | null {
  const solid = inkSolid(s, strokeWidth)
  if (!solid || !by) return solid
  // The band along the edge, as wide as `by` on each side: added to grow, cut away to shrink.
  const ring = outlineStroke({ ...solid, fill: false, stroke: true }, Math.abs(by) * 2)
  if (!ring) return solid
  const made = by > 0 ? combine([solid, ring], 'unite') : combine([solid, ring], 'subtract')
  return made ? { ...made, id: s.id, fill: true, stroke: false } : null
}

/**
 * Cut shapes out of another, with a gap round each cut: a knockout. The cutters go unless
 * `keep` is set, which leaves them in place in the hole (the same as the separate op).
 */
export function knockout(target: Shape, cutters: Shape[], gap: number, strokeWidth: number): Shape | null {
  const base = inkSolid(target, strokeWidth)
  if (!base) return null
  const holes = cutters.flatMap((c) => {
    const ink = inkSolid(c, strokeWidth)
    if (!ink) return []
    return [gap > 0 ? (offsetShape(ink, gap, 0) ?? ink) : ink]
  })
  if (!holes.length) return base
  const made = combine([base, ...holes], 'subtract')
  return made ? { ...made, id: target.id, fill: true, stroke: false } : null
}
