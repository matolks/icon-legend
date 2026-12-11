import paper from 'paper/dist/paper-core'
import { axisOf, bakeContour, boundsOf, holesOf, lineFrame, sampleShape, type Sym } from './geometry'
import { uid, type Contour, type PathNode, type Pt, type Shape, type ShapeBool } from './model'

export type BooleanOp = 'unite' | 'subtract' | 'intersect' | 'exclude'

let ready = false
function setup() {
  if (ready) return
  paper.setup(new paper.Size(1, 1))
  ready = true
}

function toItem(s: Shape): paper.PathItem {
  const children = s.contours.map((raw) => {
    const c = bakeContour(raw)
    const segments = c.nodes.map(
      (n) =>
        new paper.Segment(
          new paper.Point(n.x, n.y),
          n.in ? new paper.Point(n.in.x - n.x, n.in.y - n.y) : undefined,
          n.out ? new paper.Point(n.out.x - n.x, n.out.y - n.y) : undefined,
        ),
    )
    // A filled open path is drawn closed (the fill spans the gap), so combine it that way too.
    return new paper.Path({ segments, closed: c.closed || s.fill, insert: false })
  })
  return new paper.CompoundPath({ children, fillRule: 'evenodd', insert: false })
}

const tidy = (v: number) => Math.round(v * 1000) / 1000

/** Handles that round onto their own point describe a straight line, so they are dropped. */
function pathToContour(p: paper.Path): Contour {
  return {
    closed: p.closed,
    nodes: p.segments.map((s) => {
      const x = tidy(s.point.x)
      const y = tidy(s.point.y)
      const handle = (h: paper.Point) => {
        const q = { x: tidy(s.point.x + h.x), y: tidy(s.point.y + h.y) }
        return q.x === x && q.y === y ? undefined : q
      }
      return { x, y, in: handle(s.handleIn), out: handle(s.handleOut), r: 0 }
    }),
  }
}

const samePlace = (a: PathNode, b: PathNode) => a.x === b.x && a.y === b.y

function mergeRepeats(c: Contour): PathNode[] {
  const nodes: PathNode[] = []
  for (const n of c.nodes) {
    const last = nodes[nodes.length - 1]
    if (last && samePlace(last, n)) nodes[nodes.length - 1] = { ...last, out: n.out }
    else nodes.push(n)
  }
  if (c.closed && nodes.length > 1 && samePlace(nodes[0], nodes[nodes.length - 1])) {
    const tail = nodes.pop()!
    nodes[0] = { ...nodes[0], in: tail.in }
  }
  return nodes
}

/** True when `n` sits partway along a straight run and adds nothing to the outline. */
function isMidpoint(prev: PathNode, n: PathNode, next: PathNode): boolean {
  if (n.in || n.out || prev.out || next.in) return false
  const dx = next.x - prev.x
  const dy = next.y - prev.y
  const len = Math.hypot(dx, dy)
  if (len === 0) return false
  const offLine = Math.abs((n.x - prev.x) * dy - (n.y - prev.y) * dx) / len
  const along = (n.x - prev.x) * dx + (n.y - prev.y) * dy
  return offLine < 0.002 && along > 0 && along < len * len
}

/** Remove the points a boolean leaves behind that do not change the outline. */
export function simplifyContour(c: Contour): Contour {
  const nodes = mergeRepeats(c)
  const margin = c.closed ? 0 : 1
  for (let i = margin; i < nodes.length - margin && nodes.length > 2; ) {
    const prev = nodes[(i - 1 + nodes.length) % nodes.length]
    const next = nodes[(i + 1) % nodes.length]
    if (isMidpoint(prev, nodes[i], next)) nodes.splice(i, 1)
    else i++
  }
  return { closed: c.closed, nodes }
}

/**
 * Flatten shapes into one shape with a single path, listed bottom to top.
 * Subtract cuts the upper shapes out of the lowest. The originals are not kept.
 */
export function combine(selected: Shape[], op: BooleanOp): Shape | null {
  setup()
  let result = toItem(selected[0])
  for (const next of selected.slice(1)) result = result[op](toItem(next), { insert: false })
  const paths: paper.Path[] =
    result instanceof paper.CompoundPath ? (result.children as paper.Path[]) : [result as paper.Path]
  const contours = paths
    .filter((p) => Math.abs(p.area) > 0.001) // slivers from edges that only touch
    .map((p) => simplifyContour(pathToContour(p)))
    .filter((c) => c.nodes.length > 1)
  if (!contours.length) return null
  // Outlining what's left of an exclude redraws the same lines, so the cut only shows when filled.
  return { id: uid(), contours, fill: op === 'exclude' || selected[0].fill, stroke: selected[0].stroke }
}

type Tagged = Pt & { from: 0 | 1 }

function hull(points: Tagged[]): Tagged[] {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y)
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x)
  const half = (list: Tagged[]) => {
    const out: Tagged[] = []
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 1e-9) out.pop()
      out.push(p)
    }
    out.pop()
    return out
  }
  return [...half(pts), ...half([...pts].reverse())]
}

/**
 * Join two closed shapes with straight sides that just touch each one, like a neck between
 * a head and shoulders, and flatten everything into one shape. Returns null when one shape
 * hides the other, so there is nothing to bridge.
 */
export function bridge(selected: Shape[]): Shape | null {
  if (selected.length !== 2) return null
  const [a, b] = selected
  const tagged = (s: Shape, from: 0 | 1) => sampleShape(s).map((p) => ({ ...p, from }))
  const h = hull([...tagged(a, 0), ...tagged(b, 1)])
  const crossings = h.flatMap((p, i) => {
    const q = h[(i + 1) % h.length]
    return p.from !== q.from ? [[p, q]] : []
  })
  if (crossings.length !== 2) return null

  // Tuck each corner a hair inside its shape so the sides cross the outline cleanly.
  const centers = selected.map((s) => {
    const bx = boundsOf([s])!
    return { x: bx.x + bx.w / 2, y: bx.y + bx.h / 2 }
  })
  const tuck = (p: Tagged): PathNode => {
    // A sharp corner already meets the side cleanly; tucking it would leave a tiny step.
    const corner = selected[p.from].contours.some((c) => c.nodes.some((n) => n.r === 0 && n.x === p.x && n.y === p.y))
    if (corner) return { x: p.x, y: p.y, r: 0 }
    const c = centers[p.from]
    const d = Math.hypot(c.x - p.x, c.y - p.y) || 1
    const k = Math.min(0.02, d) / d
    return { x: p.x + (c.x - p.x) * k, y: p.y + (c.y - p.y) * k, r: 0 }
  }
  const [[p1, q1], [p2, q2]] = crossings
  const quad: Shape = {
    id: uid(),
    contours: [{ closed: true, nodes: [p1, q1, p2, q2].map(tuck) }],
    fill: a.fill,
    stroke: a.stroke,
  }
  return combine([a, quad, b], 'unite')
}

/* ---------- Live combinations ---------- */

export type LiveOp = ShapeBool['op']

export const OP_LABEL: Record<LiveOp, string> = {
  unite: 'Merge',
  subtract: 'Cut out',
  intersect: 'Keep overlap',
  exclude: 'Exclude',
  bridge: 'Bridge',
}

/**
 * Cut with gap: cut each top piece out of the bottom one with `gap` of clear space round it,
 * and keep the top pieces, so they sit in a knocked-out hole (a badge on an icon).
 */
function gapCut(pieces: Shape[], gap: number): Shape | null {
  const [base, ...cutters] = pieces
  const solid = cutters.map((p) => ({ ...p, fill: true }))
  // Stroking a filled cutter 2 × gap wide grows it by `gap` on every side.
  const grown = solid.map((p) => outlineStroke({ ...p, stroke: true }, gap * 2) ?? p)
  const cut = combine([{ ...base, fill: true, stroke: false }, ...grown], 'subtract')
  const kept = cut ? [cut, ...solid] : solid
  const made = combine(kept.map((p) => ({ ...p, fill: true, stroke: false })), 'unite')
  return made && { ...made, fill: true, stroke: false }
}

function result(op: LiveOp, pieces: Shape[], line?: number, gap?: number): Shape | null {
  if (op === 'subtract' && gap) return gapCut(pieces, gap)
  if (op === 'bridge') return pieces.length === 2 ? bridge(pieces) : combine(pieces, 'unite')
  // A line cut takes away only the band each cutter's outline covers, not its whole inside.
  const cut = op === 'subtract' && line ? [pieces[0], ...pieces.slice(1).map((p) => outlineStroke({ ...p, fill: false, stroke: true }, line) ?? p)] : pieces
  if (op === 'unite' && line) {
    // Merge as drawn: each piece's stroke becomes solid ink first, so the result is exactly
    // what's on screen. Rings stay rings and shapes inside a stroked shape stay visible.
    const inked = pieces.map((p) => (p.stroke ? (outlineStroke(p, line) ?? p) : p))
    const made = combine(inked, 'unite')
    return made && { ...made, fill: true, stroke: false }
  }
  return combine(cut, op)
}

/** Ops whose `line` width matters: a cut along outlines, and a merge of what's drawn. */
const usesLine = (op: LiveOp) => op === 'subtract' || op === 'unite'

/** What a combination is called: a cut-out along outlines is a "Cut line". */
export const liveLabel = (b: ShapeBool) => (b.gap && b.op === 'subtract' ? 'Cut with gap' : b.line ? (b.op === 'subtract' ? 'Cut line' : b.op === 'unite' ? 'Merge as drawn' : OP_LABEL[b.op]) : OP_LABEL[b.op])

/**
 * Unpack combinations that use the same operation into their pieces, so every shape stays
 * movable on its own. This never changes the result: merging, keeping the overlap and
 * cutting the overlap don't depend on grouping, and cutting B then C out of A is cutting
 * both out of A. A cut-out only unpacks as the base (the bottom piece), since cutting a
 * cut-out out of something is not the same.
 */
export function unpack(pieces: Shape[], op: LiveOp, line?: number, gap?: number): Shape[] {
  if (op === 'bridge') return pieces
  const same = (b: ShapeBool) => b.op === op && (b.line ?? 0) === (line ?? 0) && (b.gap ?? 0) === (gap ?? 0)
  return pieces.flatMap((p, i) => (p.bool && same(p.bool) && (op !== 'subtract' || i === 0) ? p.bool.children : [p]))
}

/** Combine shapes but keep them as pieces, so they can still be moved and the result redone. */
export function makeLive(pieces: Shape[], op: LiveOp, line?: number, gap?: number): Shape | null {
  const flat = unpack(pieces, op, line, gap)
  const made = result(op, flat, line, gap)
  if (!made) return null
  // An unpacked bottom combination keeps the paint it had, not its first piece's.
  const paint =
    (op === 'unite' && line) || (op === 'subtract' && gap)
      ? { fill: true, stroke: false }
      : flat !== pieces && pieces[0].bool
        ? { fill: pieces[0].fill, stroke: pieces[0].stroke }
        : {}
  return { ...made, ...paint, id: uid(), bool: boolFor(op, flat, line, gap) }
}

function boolFor(op: LiveOp, children: Shape[], line?: number, gap?: number): ShapeBool {
  return {
    op,
    children,
    ...(line && usesLine(op) ? { line } : {}),
    ...(gap && op === 'subtract' ? { gap } : {}),
  }
}

/**
 * Work a live combination out again after its pieces or operation changed. With one piece
 * left it is no longer a combination, so that piece takes its place; with none it goes.
 * A result that is empty (say the pieces no longer overlap) is kept, so moving back restores it.
 */
/** `line` and `gap` default to the shape's own while the op stays; pass 0 to drop one. */
export function relive(
  s: Shape,
  given: Shape[],
  op: LiveOp = s.bool!.op,
  line: number | undefined = op === s.bool!.op ? s.bool!.line : undefined,
  gap: number | undefined = op === s.bool!.op ? s.bool!.gap : undefined,
): Shape[] {
  const pieces = unpack(given, op, line, gap)
  if (!pieces.length) return []
  if (pieces.length === 1) return [pieces[0]]
  const made = result(op, pieces, line, gap)
  const solid = (!!line && op === 'unite') || (!!gap && op === 'subtract')
  const paint = solid ? { fill: true, stroke: false } : {}
  return [{ ...s, ...paint, contours: made?.contours ?? [], bool: boolFor(op, pieces, line, gap) }]
}

/** Drop the pieces and keep only the result: a plain path again. */
export function flatten(s: Shape): Shape {
  const { bool: _pieces, ...plain } = s
  return plain
}

/* ---------- Outline stroke ---------- */

/** Unite many shapes in pairs, so no single union grows huge. */
function uniteAll(items: paper.PathItem[]): paper.PathItem | null {
  let list = items
  while (list.length > 1) {
    const next: paper.PathItem[] = []
    for (let i = 0; i < list.length; i += 2) next.push(i + 1 < list.length ? list[i].unite(list[i + 1], { insert: false }) : list[i])
    list = next
  }
  return list[0] ?? null
}

/** Points along a contour: corners exactly, curves in small steps. */
function polyline(c: Contour): { pts: Pt[]; corners: boolean[] } {
  const b = bakeContour(c)
  const n = b.nodes.length
  const segCount = b.closed ? n : n - 1
  const pts: Pt[] = []
  const corners: boolean[] = []
  for (let i = 0; i < segCount; i++) {
    const a = b.nodes[i]
    const z = b.nodes[(i + 1) % n]
    const curve = !!(a.out || z.in)
    const steps = curve ? 24 : 1
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      if (!curve) pts.push({ x: a.x, y: a.y })
      else {
        const p0 = a, c1 = a.out ?? a, c2 = z.in ?? z, p1 = z
        const u = 1 - t
        pts.push({
          x: u * u * u * p0.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * p1.x,
          y: u * u * u * p0.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * p1.y,
        })
      }
      corners.push(k === 0)
    }
  }
  if (!b.closed && n) {
    pts.push({ x: b.nodes[n - 1].x, y: b.nodes[n - 1].y })
    corners.push(true)
  }
  return { pts, corners }
}

/**
 * Turn a shape's stroke into real filled shape: the fill (if any) united with the band the
 * stroke covers, with the round joins and caps it draws. The result has no stroke, so later
 * cuts take out exactly the ink you see. Holes in filled shapes stay unstroked, as drawn.
 */
export function outlineStroke(s: Shape, width: number): Shape | null {
  setup()
  const r = width / 2
  const parts: paper.PathItem[] = []
  if (s.fill) parts.push(toItem({ ...s, contours: s.contours }))
  if (s.stroke && r > 0) {
    const holes = s.fill ? holesOf(s) : s.contours.map(() => false)
    s.contours.forEach((c, ci) => {
      if (holes[ci] || c.nodes.length < 2) return
      const { pts, corners } = polyline(c)
      const count = c.closed ? pts.length : pts.length - 1
      const normals: (Pt | null)[] = []
      for (let i = 0; i < count; i++) {
        const a = pts[i]
        const b = pts[(i + 1) % pts.length]
        const len = Math.hypot(b.x - a.x, b.y - a.y)
        if (len < 1e-6) {
          normals.push(null)
          continue
        }
        const nx = (-(b.y - a.y) / len) * r
        const ny = ((b.x - a.x) / len) * r
        normals.push({ x: nx, y: ny })
        const band = [
          [a.x + nx, a.y + ny],
          [b.x + nx, b.y + ny],
          [b.x - nx, b.y - ny],
          [a.x - nx, a.y - ny],
        ].map(([x, y]) => new paper.Point(x, y))
        parts.push(new paper.Path({ segments: band, closed: true, insert: false }))
      }
      // Where one band turns into the next (all along a curve), the outside of the bend leaves
      // a thin triangle uncovered. A wedge on each side closes it.
      const valid = normals.map((n, i) => ({ n, i })).filter((x): x is { n: Pt; i: number } => x.n !== null)
      for (let k = 0; k < valid.length; k++) {
        if (!c.closed && k === valid.length - 1) break
        const prev = valid[k].n
        const next = valid[(k + 1) % valid.length].n
        const at = pts[(valid[(k + 1) % valid.length].i) % pts.length]
        for (const sgn of [1, -1]) {
          const wedge = [at, { x: at.x + sgn * prev.x, y: at.y + sgn * prev.y }, { x: at.x + sgn * next.x, y: at.y + sgn * next.y }]
          parts.push(new paper.Path({ segments: wedge.map((q) => new paper.Point(q.x, q.y)), closed: true, insert: false }))
        }
      }
      // Round joins and caps: a disc at every corner and open end. Along curves the small
      // steps turn so little that the bands meet without gaps.
      pts.forEach((p, i) => {
        if (corners[i]) parts.push(new paper.Path.Circle({ center: new paper.Point(p.x, p.y), radius: r, insert: false }))
      })
    })
  }
  const all = uniteAll(parts)
  if (!all) return null
  const paths: paper.Path[] = all instanceof paper.CompoundPath ? (all.children as paper.Path[]) : [all as paper.Path]
  const contours = paths
    .filter((p) => Math.abs(p.area) > 0.001)
    .map((p) => simplifyContour(pathToContour(p)))
    .filter((c) => c.nodes.length > 1)
  if (!contours.length) return null
  const { gen: _g, bool: _b, ...rest } = s
  return { ...rest, contours, fill: true, stroke: false }
}

/* ---------- Hollow ---------- */

/**
 * Hollow a filled shape into a ring `width` wide that follows its outline: what's left is
 * the band just inside the edge. Holes it already has get the same ring inside them.
 */
export function hollow(s: Shape, width: number): Shape | null {
  if (s.contours.some((c) => !c.closed) || width <= 0) return null
  const band = outlineStroke({ ...s, fill: false, stroke: true }, width * 2)
  if (!band) return null
  const made = combine([{ ...s, fill: true, stroke: false }, band], 'intersect')
  if (!made) return null
  const { gen: _g, bool: _b, turn: _t, ...rest } = s
  return { ...rest, contours: made.contours, fill: true, stroke: false }
}

/* ---------- Mirror a half, or repeat a slice ---------- */

const FAR = 10000

/** Turn the boolean result back into contours, dropping slivers. */
function contoursOf(whole: paper.PathItem): Contour[] {
  const paths: paper.Path[] = whole instanceof paper.CompoundPath ? (whole.children as paper.Path[]) : [whole as paper.Path]
  return paths
    .filter((p) => Math.abs(p.area) > 0.001)
    .map((p) => simplifyContour(pathToContour(p)))
    .filter((c) => c.nodes.length > 1)
}

const areaOf = (p: paper.PathItem) => Math.abs((p as paper.PathItem & { area: number }).area)

/**
 * Make a shape symmetric by keeping one half and mirroring it onto the other: everything on
 * the `keep` side of the line is kept, and its mirror image replaces the rest. The two sides
 * don't need matching points, so this works however far one side has been edited. Works on
 * closed (or filled) shapes; returns null for open lines, or when nothing is on the kept side.
 * `band` (upright and level lines only) limits it to a stretch along the line.
 */
export function mirrorHalf(s: Shape, sym: Sym, keep: 'low' | 'high', band?: [number, number]): Shape | null {
  if (sym.kind !== 'mirror') return null
  if (!s.fill && s.contours.some((c) => !c.closed)) return null
  setup()
  const axis = axisOf(sym.angle)
  const { d, n } = lineFrame(sym.angle)
  const side = (low: boolean): paper.PathItem => {
    if (axis) {
      // `band` limits the mirror to a stretch along the line, e.g. only the top of a shape when
      // mirroring left onto right: outside it the shape stays exactly as it is.
      const [b0, b1] = band ? [Math.min(...band), Math.max(...band)] : [-FAR, FAR]
      const v = axis === 'x' ? sym.x : sym.y
      const r =
        axis === 'x'
          ? new paper.Rectangle(low ? v - FAR : v, b0, FAR, b1 - b0)
          : new paper.Rectangle(b0, low ? v - FAR : v, b1 - b0, FAR)
      return new paper.Path.Rectangle({ rectangle: r, insert: false })
    }
    const k = low ? -FAR : FAR
    const p = (a: number, b: number) => new paper.Point(sym.x + d.x * a + n.x * b, sym.y + d.y * a + n.y * b)
    return new paper.Path({ segments: [p(-FAR, 0), p(FAR, 0), p(FAR, k), p(-FAR, k)], closed: true, insert: false })
  }
  const useBand = !!band && !!axis
  const lowSide = keep === 'low'
  const item = toItem(s)
  const half = item.intersect(side(lowSide), { insert: false })
  if (areaOf(half) < 0.001) return null
  const flipped = half.clone({ insert: false }) as paper.PathItem
  // Mirror across the line: 2·d·dᵀ − 1, about the line's point.
  const a = 2 * d.x * d.x - 1
  const b = 2 * d.x * d.y
  const e = 2 * d.y * d.y - 1
  flipped.transform(new paper.Matrix(a, b, b, e, sym.x - a * sym.x - b * sym.y, sym.y - b * sym.x - e * sym.y))
  // Without a band the kept half is all that's left; with one, the rest of the shape stays too.
  const base = useBand ? item.subtract(side(!lowSide), { insert: false }) : half
  const contours = contoursOf(base.unite(flipped, { insert: false }))
  if (!contours.length) return null
  const { gen: _g, bool: _b, turn: _t, ...rest } = s
  return { ...rest, contours }
}

/**
 * Make a shape the same all the way round: the slice at the top (one nth of a turn, centred
 * on straight up from the centre) is kept and turned into every other slice's place. Works on
 * closed (or filled) shapes; returns null for open lines, or when nothing is in the top slice.
 */
export function repeatSlice(s: Shape, sym: Sym): Shape | null {
  if (sym.kind !== 'turn') return null
  if (!s.fill && s.contours.some((c) => !c.closed)) return null
  setup()
  const n = Math.max(2, Math.round(sym.n))
  const step = 360 / n
  // The slice as a fan out to far away, with enough points along its rim to stay round.
  const rim = Math.max(2, Math.ceil(step / 15))
  const pts = [new paper.Point(sym.x, sym.y)]
  for (let i = 0; i <= rim; i++) {
    const t = ((-90 - step / 2 + (step * i) / rim) * Math.PI) / 180
    pts.push(new paper.Point(sym.x + FAR * Math.cos(t), sym.y + FAR * Math.sin(t)))
  }
  const slice = toItem(s).intersect(new paper.Path({ segments: pts, closed: true, insert: false }), { insert: false })
  if (areaOf(slice) < 0.001) return null
  let whole: paper.PathItem = slice
  for (let k = 1; k < n; k++) {
    const turned = slice.clone({ insert: false }) as paper.PathItem
    turned.rotate(step * k, new paper.Point(sym.x, sym.y))
    whole = whole.unite(turned, { insert: false })
  }
  const contours = contoursOf(whole)
  if (!contours.length) return null
  const { gen: _g, bool: _b, turn: _t, ...rest } = s
  return { ...rest, contours }
}
