import paper from 'paper/dist/paper-core'
import { bakeContour } from './geometry'
import { uid, type Contour, type PathNode, type Shape } from './model'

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
    return new paper.Path({ segments, closed: c.closed, insert: false })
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
