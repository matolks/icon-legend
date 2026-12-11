import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as RPE } from 'react'
import {
  applySym,
  axisOf,
  lineFrame,
  symCenter,
  symPairs,
  unpairedPoints,
  type Mirror,
  type Sym,
  bendSegment,
  boundsOf,
  dist,
  inPolygon,
  insertNode,
  joinEnds,
  makeEllipse,
  makeLine,
  makePath,
  makeRect,
  mapPoints,
  measureGaps,
  nearestOnShape,
  pointOnShape,
  reverseContour,
  pivotFor,
  rotatePt,
  rotateShapes,
  shapeD,
  strokeD,
  toggleSmooth,
  type Box,
} from './core/geometry'
import type { PathNode, Pt, Shape } from './core/model'
import { edgePadding, keylineGuides } from './core/guideRules'
import { makeShape, scaleTurned, turnedFrame, type Preset, type TurnedFrame } from './core/shapes'
import type { Editor } from './store'

export type Tool = 'select' | 'node' | 'rect' | 'ellipse' | 'shape' | 'line' | 'pen'
type BoxTool = 'rect' | 'ellipse' | 'shape'
const BOX_TOOLS: Tool[] = ['rect', 'ellipse', 'shape']
/** `segs` are sides, keyed "shape:contour:side"; side i runs from point i to the next. */
export type Selection = { shapes: string[]; nodes: string[]; segs?: string[] }
export const EMPTY: Selection = { shapes: [], nodes: [] }

export const nodeKey = (id: string, c: number, n: number) => `${id}:${c}:${n}`
export function parseKey(k: string) {
  const [shape, c, n] = k.split(':')
  return { shape, c: Number(c), n: Number(n) }
}

const HANDLES: Record<string, [number, number]> = {
  nw: [-1, -1], n: [0, -1], ne: [1, -1], e: [1, 0], se: [1, 1], s: [0, 1], sw: [-1, 1], w: [-1, 0],
}

type NodeHit = { shape: string; c: number; n: number; pt: Pt }
type Drag = { moved: boolean; start: Pt; mirrors?: MirrorGroup[] } & (
  | { kind: 'move'; orig: Shape[]; ids: Set<string>; box: Box | null; clearOnClick: boolean }
  | { kind: 'resize'; orig: Shape[]; ids: Set<string>; box: Box; handle: string; turned?: TurnedFrame }
  | { kind: 'marquee'; mode: PickMode; path: Pt[] }
  | { kind: 'symline' }
  | { kind: 'symband'; edge: 0 | 1 }
  | { kind: 'nodes'; orig: Shape[]; keys: Set<string>; grabbed: Pt }
  | { kind: 'bez'; orig: Shape[]; key: string; which: 'in' | 'out' }
  | { kind: 'create'; orig: Shape[]; tool: BoxTool | 'line'; id: string }
  | { kind: 'rotate'; orig: Shape[]; ids: Set<string>; center: Pt; a0: number }
  | { kind: 'penHandle'; shape: string; c: number; n: number }
  | { kind: 'bend'; orig: Shape[]; shape: string; c: number; seg: number; t: number; additive: boolean }
)

/** How a drag-select changes the selection: Shift adds to it, Alt takes away from it. */
type PickMode = 'replace' | 'add' | 'remove'
const pickMode = (e: { shiftKey: boolean; altKey: boolean }): PickMode => (e.altKey ? 'remove' : e.shiftKey ? 'add' : 'replace')

/**
 * The mirror line (or turning centre) for Make symmetric, drawn on the canvas while that panel
 * is open. The line, the centre and the band's edges can be dragged. `preview` shades the side
 * that will be replaced, or for turning, the slice that will be kept.
 */
export type SymGuide = {
  sym: Sym
  band: [number, number] | null
  preview: 'low' | 'high' | null
  setPoint: (p: Pt) => void
  setBand: (b: [number, number]) => void
}

/** Live Mirror's symmetry, and whether its line was only guessed from the selection. */
export type LiveSym = { sym: Sym; guessed: boolean }

/** Shapes that copy point edits to each other through one symmetry. */
type MirrorGroup = { m: Mirror; ids: string[] }

/** Cut a polygon down to one side of a line through `c` across direction `n` (side -1 or 1). */
function clipSide(poly: Pt[], c: Pt, n: Pt, side: -1 | 1): Pt[] {
  const f = (p: Pt) => side * ((p.x - c.x) * n.x + (p.y - c.y) * n.y)
  const out: Pt[] = []
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]
    const fa = f(a)
    const fb = f(b)
    if (fa >= 0) out.push(a)
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb)
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    }
  })
  return out
}
const ptsAttr = (ps: Pt[]) => ps.map((p) => `${p.x},${p.y}`).join(' ')
const grow = (b: Box, k: number): Box => ({ x: b.x - k, y: b.y - k, w: b.w + 2 * k, h: b.h + 2 * k })
const boxCorners = (b: Box): Pt[] => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }]

/**
 * The stretch of the line through `c` along `d` that crosses the box, or, when it misses the
 * box, `reach` either side of `c`. The end along +d comes second.
 */
function lineInBox(c: Pt, d: Pt, b: Box, reach: number): [Pt, Pt] {
  let t0 = -Infinity
  let t1 = Infinity
  for (const [p, v, lo, hi] of [[c.x, d.x, b.x, b.x + b.w], [c.y, d.y, b.y, b.y + b.h]] as const) {
    if (Math.abs(v) < 1e-12) {
      if (p < lo || p > hi) t0 = Infinity
      continue
    }
    const a = (lo - p) / v
    const z = (hi - p) / v
    t0 = Math.max(t0, Math.min(a, z))
    t1 = Math.min(t1, Math.max(a, z))
  }
  if (!(t0 < t1)) [t0, t1] = [-reach, reach]
  const at = (t: number) => ({ x: c.x + d.x * t, y: c.y + d.y * t })
  return [at(t0), at(t1)]
}

export type SelectMode = 'rect' | 'lasso'

type Props = {
  ed: Editor
  tool: Tool
  setTool: (t: Tool) => void
  sel: Selection
  setSel: (s: Selection) => void
  step: number
  centerSnap: boolean
  showGaps: boolean
  /** What the Shape tool draws, with its settings. */
  preset: Preset
  /** Every shape as drawn. Differs from ed.shapes while a combined shape is open for editing. */
  ink: Shape[]
  inGroup: boolean
  /** Draw Material's keyline shapes as faint guides. */
  keylines: boolean
  /** Copy point edits through this symmetry: across a line at any angle, or round a centre. */
  mirror: LiveSym | null
  /** Move the shared line or centre, when it is dragged on the canvas. */
  setSymPoint: (p: Pt) => void
  sym: SymGuide | null
  selectMode: SelectMode
  onEnterGroup: (id: string) => void
  onExitGroup: () => void
}

const CENTER_PULL_PX = 5
const SAFE_PULL_PX = 5
const SQUARE_PULL_PX = 6

const isEnd = (nodes: PathNode[], n: number) => n === 0 || n === nodes.length - 1

export function Canvas({ ed, tool, setTool, sel, setSel, step, centerSnap, showGaps, preset, ink, inGroup, keylines, mirror, setSymPoint, sym, selectMode, onEnterGroup, onExitGroup }: Props) {
  const { size, shapes } = ed

  /**
   * How live Mirror matches up the selected shapes: one line (or centre) for the whole
   * selection, so separate shapes like two eyes mirror each other. While the line is only
   * guessed, a shape that line can't match (fewer than half its points) uses its own middle.
   */
  const mirrorGroups = (all: Shape[]): MirrorGroup[] => {
    if (!mirror) return []
    const picked = all.filter((s) => sel.shapes.includes(s.id))
    if (!picked.length) return []
    // With no matches at all the line still shows, so it's clear where it is.
    const shared = symPairs(picked, mirror.sym) ?? { sym: mirror.sym, links: new Map() }
    const lone = new Set(unpairedPoints(picked, shared))
    const fits = (s: Shape) => {
      const keys = s.contours.flatMap((c, ci) => c.nodes.map((_, ni) => nodeKey(s.id, ci, ni)))
      return keys.filter((k) => !lone.has(k)).length * 2 >= keys.length
    }
    const groups: MirrorGroup[] = []
    const together = picked.filter((s) => !mirror.guessed || fits(s))
    if (together.length) groups.push({ m: together.length === picked.length ? shared : symPairs(together, mirror.sym) ?? shared, ids: together.map((s) => s.id) })
    for (const s of picked) {
      if (together.includes(s)) continue
      const own = { ...mirror.sym, ...symCenter([s], size) }
      groups.push({ m: symPairs([s], own) ?? { sym: own, links: new Map() }, ids: [s.id] })
    }
    return groups
  }
  /**
   * With Mirror on, copy what a point drag changed onto the matching points across the line.
   * The pairs and the line come from the shapes as they were when the drag began, so they
   * hold still while you drag.
   */
  const mirrored = (d: Drag & { orig: Shape[] }, next: Shape[]): Shape[] => {
    if (!mirror) return next
    const groups = (d.mirrors ??= mirrorGroups(d.orig))
    let out = next
    for (const g of groups) {
      const ids = new Set(g.ids)
      const done = new Map(applySym(d.orig.filter((s) => ids.has(s.id)), out.filter((s) => ids.has(s.id)), g.m).map((s) => [s.id, s]))
      out = out.map((s) => done.get(s.id) ?? s)
    }
    return out
  }
  const strokeWidth = ed.variant.strokeWidth
  const svgRef = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [px, setPx] = useState(600)
  const [marquee, setMarquee] = useState<Box | null>(null)
  const [lasso, setLasso] = useState<Pt[] | null>(null)
  const [magnet, setMagnet] = useState<Pt | null>(null)
  const [centered, setCentered] = useState({ x: false, y: false })
  const [even, setEven] = useState<{ at: Pt; label: string } | null>(null)
  const [turn, setTurn] = useState<{ at: Pt; deg: number } | null>(null)
  /** Band edges that a drag has snapped to, drawn while it lasts. */
  const [safe, setSafe] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] })
  const [hover, setHover] = useState<Pt | null>(null)
  const [pen, setPen] = useState<{ shape: string; c: number } | null>(null)

  const margin = size / 8
  const extent = size + margin * 2
  const u = extent / px // icon units per screen pixel

  useLayoutEffect(() => {
    const el = svgRef.current!
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setPx(Math.max(1, Math.min(r.width, r.height)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const finishPen = () => {
    if (!pen) return
    const s = shapes.find((x) => x.id === pen.shape)
    if (s && s.contours[pen.c]?.nodes.length < 2) {
      ed.editShapes((all) => all.filter((x) => x.id !== pen.shape), true)
      setSel(EMPTY)
    }
    setPen(null)
    setHover(null)
  }

  useEffect(() => {
    if (tool !== 'pen') finishPen()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, size, ed.icon.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (pen && (e.key === 'Escape' || e.key === 'Enter')) finishPen()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const toPt = (e: { clientX: number; clientY: number }): Pt => {
    const m = svgRef.current!.getScreenCTM()!.inverse()
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m)
    return { x: p.x, y: p.y }
  }

  const q = (v: number) => (step > 0 ? Math.round(v / step) * step : Math.round(v * 100) / 100)
  const grid = (p: Pt): Pt => ({ x: q(p.x), y: q(p.y) })
  const fine = (p: Pt): Pt => ({ x: Math.round(p.x * 1000) / 1000, y: Math.round(p.y * 1000) / 1000 })

  /**
   * Snap onto the inner edge of the clear-space band, measured on the ink: a stroked path
   * stops half a stroke inside it (`pad`), a fill-only path right on it (`pad` 0).
   * Records which band edge caught it in `hits` so it can be drawn.
   */
  const band = edgePadding(size)
  const bandPad = (list: Shape[]) => (list.some((s) => s.stroke) ? strokeWidth / 2 : 0)
  // Judged on where the pointer really is, not the grid-rounded value: the stroked target
  // (2.25 at 16) sits between ½ steps, so a rounded value would never come close enough.
  const toSafe = (raw: number, fallback: number, pad: number, hits: number[]): number => {
    for (const [t, line] of [
      [band + pad, band],
      [size - band - pad, size - band],
    ]) {
      if (Math.abs(raw - t) < SAFE_PULL_PX * u) {
        hits.push(line)
        return t
      }
    }
    return fallback
  }
  const safePt = (p: Pt, pad: number) => {
    const g = grid(p)
    const hx: number[] = []
    const hy: number[] = []
    const pt = { x: toSafe(p.x, g.x, pad, hx), y: toSafe(p.y, g.y, pad, hy) }
    return { pt, hits: { x: hx, y: hy } }
  }

  /**
   * Snap to another point first, because that is how shapes get connected. Then onto the
   * edge of another shape, so a line can start or end on it. Then the grid.
   */
  const snapPoint = (
    p: Pt,
    skip: (h: NodeHit) => boolean,
    skipEdges: (id: string) => boolean = () => false,
  ): { pt: Pt; hit: NodeHit | null; edge: boolean; safe?: { x: number[]; y: number[] } } => {
    let best: NodeHit | null = null
    let bestD = 8 * u
    // Hidden shapes are out of the way entirely: nothing snaps to them.
    shapes.filter((s) => !s.hidden).forEach((s) =>
      s.contours.forEach((c, ci) =>
        c.nodes.forEach((n, ni) => {
          const h = { shape: s.id, c: ci, n: ni, pt: { x: n.x, y: n.y } }
          const d = Math.hypot(n.x - p.x, n.y - p.y)
          if (d < bestD && !skip(h)) {
            best = h
            bestD = d
          }
        }),
      ),
    )
    const found = best as NodeHit | null
    if (found) return { pt: found.pt, hit: found, edge: false, safe: { x: [], y: [] } }
    let onEdge: Pt | null = null
    let edgeD = 6 * u
    for (const s of shapes) {
      if (s.hidden || skipEdges(s.id)) continue
      const h = nearestOnShape(s, p)
      if (!h || h.d >= edgeD) continue
      // nearestOnShape samples coarsely, so refine around the best sample.
      let t = h.t
      for (let span = 1 / 32; span > 1e-4; span /= 2)
        for (const tt of [t - span, t + span]) {
          if (tt < 0 || tt > 1) continue
          if (dist(pointOnShape(s, { ...h, t: tt }), p) < dist(pointOnShape(s, { ...h, t }), p)) t = tt
        }
      const pt = pointOnShape(s, { ...h, t })
      edgeD = dist(pt, p)
      onEdge = { x: Math.round(pt.x * 1000) / 1000, y: Math.round(pt.y * 1000) / 1000 }
    }
    if (onEdge) return { pt: onEdge, hit: null, edge: true, safe: { x: [] as number[], y: [] as number[] } }
    const banded = safePt(p, strokeWidth / 2)
    return { pt: banded.pt, hit: null, edge: false, safe: banded.hits }
  }

  /** Pull width and height together when they are nearly equal, for circles and squares. */
  const evenUp = (w: number, h: number, bypass: boolean): [number, number, boolean] => {
    if (bypass || !w || !h) return [w, h, false]
    if (Math.abs(Math.abs(w) - Math.abs(h)) >= SQUARE_PULL_PX * u) return [w, h, false]
    const k = Math.max(Math.abs(w), Math.abs(h))
    return [Math.sign(w) * k, Math.sign(h) * k, true]
  }

  const clampIds = (ids: string[]) => ids.filter((id) => shapes.some((s) => s.id === id))
  const selectedIds = new Set(clampIds(sel.shapes))
  const selected = shapes.filter((s) => selectedIds.has(s.id))
  const box = boundsOf(selected)
  // A single shape turned off the quarter turns gets a box that turns with it, so its
  // handles resize along its own sides instead of slanting it.
  const turned = selected.length === 1 ? turnedFrame(selected[0]) : null

  // Live Mirror's matching for the selection as it is now (or as it was when a drag began),
  // and the points it can't match: edits to those won't be copied, so they're marked.
  const symSig = mirror ? JSON.stringify(mirror) : ''
  const liveGroups = useMemo(
    () => (mirror && tool === 'node' ? mirrorGroups(shapes) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shapes, sel.shapes, symSig, tool, size],
  )
  const lonePoints = useMemo(() => {
    if (!mirror || tool !== 'node') return new Set<string>()
    const grouped = new Set(liveGroups.flatMap((g) => g.ids))
    return new Set([
      ...liveGroups.flatMap((g) => unpairedPoints(shapes.filter((s) => g.ids.includes(s.id)), g.m)),
      ...unpairedPoints(selected.filter((s) => !grouped.has(s.id)), null),
    ])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveGroups])

  const touch = (d: Drag) => {
    if (!d.moved) {
      d.moved = true
      ed.checkpoint()
    }
  }

  const penDown = (p: Pt) => {
    const { pt, hit } = snapPoint(p, () => false, (id) => id === pen?.shape)
    const hitShape = hit && shapes.find((s) => s.id === hit.shape)
    const hitContour = hit && hitShape ? hitShape.contours[hit.c] : null
    const openEnd = hit && hitContour && !hitContour.closed && isEnd(hitContour.nodes, hit.n)

    if (pen) {
      const cur = shapes.find((s) => s.id === pen.shape)!.contours[pen.c]
      if (hit && hit.shape === pen.shape && hit.c === pen.c) {
        if (hit.n === cur.nodes.length - 1) return finishPen()
        if (hit.n === 0 && cur.nodes.length > 2) {
          // A closed pen path has an inside, so it becomes a filled shape like the others.
          ed.editShapes((all) =>
            joinEnds(all, { shape: pen.shape, c: pen.c, atStart: false }, { shape: pen.shape, c: pen.c, atStart: true }).map((x) =>
              x.id === pen.shape && x.contours.every((c) => c.closed) ? { ...x, fill: true, stroke: false } : x,
            ),
          )
          setPen(null)
          setHover(null)
          return
        }
      } else if (hit && openEnd) {
        ed.editShapes((all) => joinEnds(all, { shape: pen.shape, c: pen.c, atStart: false }, { shape: hit.shape, c: hit.c, atStart: hit.n === 0 }))
        setPen(null)
        setHover(null)
        return
      }
      const n = cur.nodes.length
      ed.editShapes((all) =>
        all.map((s) =>
          s.id !== pen.shape
            ? s
            : { ...s, contours: s.contours.map((c, i) => (i === pen.c ? { ...c, nodes: [...c.nodes, { ...pt, r: 0 }] } : c)) },
        ),
      )
      drag.current = { kind: 'penHandle', moved: true, start: pt, shape: pen.shape, c: pen.c, n }
      return
    }

    if (hit && openEnd) {
      // Continue drawing from an existing open end.
      if (hit.n === 0) {
        ed.editShapes((all) =>
          all.map((s) =>
            s.id !== hit.shape ? s : { ...s, contours: s.contours.map((c, i) => (i === hit.c ? reverseContour(c) : c)) },
          ),
        )
      }
      setPen({ shape: hit.shape, c: hit.c })
      setSel({ shapes: [hit.shape], nodes: [] })
      return
    }

    const s = makePath(pt)
    ed.editShapes((all) => [...all, s])
    setPen({ shape: s.id, c: 0 })
    setSel({ shapes: [s.id], nodes: [] })
    drag.current = { kind: 'penHandle', moved: true, start: pt, shape: s.id, c: 0, n: 0 }
  }

  const onDown = (e: RPE<SVGSVGElement>) => {
    if (e.button !== 0) return
    // The canvas keeps the pointer, so a number box would stay focused and keep showing what
    // was typed into it for the old selection. Let go of it.
    const focused = document.activeElement as HTMLElement | null
    if (focused?.matches('input, select')) focused.blur()
    svgRef.current!.setPointerCapture(e.pointerId)
    const p = toPt(e)
    const data = (e.target as SVGElement).dataset

    if ((sym || mirror) && data.symline) {
      drag.current = { kind: 'symline', moved: false, start: p }
      return
    }
    if (sym && data.symband) {
      drag.current = { kind: 'symband', moved: false, start: p, edge: data.symband === '1' ? 1 : 0 }
      return
    }

    if (tool === 'pen') return penDown(p)

    if (BOX_TOOLS.includes(tool) || tool === 'line') {
      const start = tool === 'line' ? snapPoint(p, () => false).pt : safePt(p, strokeWidth / 2).pt
      drag.current = { kind: 'create', moved: false, start, orig: shapes, tool: tool as BoxTool | 'line', id: '' }
      return
    }

    if (data.rotate && box) {
      const center = pivotFor(selected)
      drag.current = { kind: 'rotate', moved: false, start: p, orig: shapes, ids: selectedIds, center, a0: Math.atan2(p.y - center.y, p.x - center.x) }
      return
    }

    if (data.bbox && box) {
      drag.current = turned
        ? { kind: 'resize', moved: false, start: p, orig: shapes, ids: selectedIds, box: turned.box, handle: data.bbox, turned }
        : { kind: 'resize', moved: false, start: p, orig: shapes, ids: selectedIds, box, handle: data.bbox }
      return
    }

    if (tool === 'node') {
      if (data.bez) {
        const [shape, c, n, which] = data.bez.split(':')
        drag.current = { kind: 'bez', moved: false, start: p, orig: shapes, key: nodeKey(shape, +c, +n), which: which as 'in' | 'out' }
        return
      }
      if (data.node) {
        const key = data.node
        let keys = sel.nodes
        if (e.shiftKey) keys = keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]
        else if (!keys.includes(key)) keys = [key]
        setSel({ shapes: sel.shapes, nodes: keys })
        const r = parseKey(key)
        const n = shapes.find((s) => s.id === r.shape)!.contours[r.c].nodes[r.n]
        drag.current = { kind: 'nodes', moved: false, start: p, orig: shapes, keys: new Set(keys), grabbed: { x: n.x, y: n.y } }
        return
      }
      if (data.shape) {
        // Shift keeps the sides already picked on this shape, so several can be selected.
        const keep = e.shiftKey && sel.shapes.length === 1 && sel.shapes[0] === data.shape
        setSel({ shapes: [data.shape], nodes: [], segs: keep ? sel.segs : undefined })
        // Grabbing a side (not the inside of a filled shape) bends it; clicking it selects it.
        const s = shapes.find((x) => x.id === data.shape)!
        const h = nearestOnShape(s, p)
        if (h && h.d <= Math.max(strokeWidth / 2, 6 * u) + u) {
          drag.current = { kind: 'bend', moved: false, start: p, orig: shapes, shape: s.id, c: h.c, seg: h.seg, t: h.t, additive: keep }
        }
        return
      }
      const mode = pickMode(e)
      if (mode === 'replace') setSel(EMPTY)
      drag.current = { kind: 'marquee', moved: false, start: p, mode, path: [p] }
      return
    }

    if (data.shape) {
      const id = data.shape
      let ids = [...selectedIds]
      if (e.shiftKey) ids = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
      else if (!ids.includes(id)) ids = [id]
      setSel({ shapes: ids, nodes: [] })
      const moving = shapes.filter((s) => ids.includes(s.id))
      drag.current = { kind: 'move', moved: false, start: p, orig: shapes, ids: new Set(ids), box: boundsOf(moving), clearOnClick: false }
      return
    }

    if (data.selbody && !e.shiftKey) {
      // Clicking a selected combination's hole keeps it selected, so a double-click can open it.
      const keep = selected.length === 1 && !!selected[0].bool
      drag.current = { kind: 'move', moved: false, start: p, orig: shapes, ids: selectedIds, box, clearOnClick: !keep }
      return
    }

    const mode = pickMode(e)
    if (mode === 'replace') setSel(EMPTY)
    drag.current = { kind: 'marquee', moved: false, start: p, mode, path: [p] }
  }

  const onMove = (e: RPE<SVGSVGElement>) => {
    const p = toPt(e)
    if (tool === 'pen' && !drag.current) {
      const snap = snapPoint(p, () => false, (id) => id === pen?.shape)
      if (pen) setHover(snap.pt)
      setMagnet(snap.hit || snap.edge ? snap.pt : null)
    }
    const d = drag.current
    if (!d) return

    if (d.kind === 'bend') {
      if (!d.moved && dist(p, d.start) < 2 * u) return
      touch(d)
      const delta = { x: p.x - d.start.x, y: p.y - d.start.y }
      ed.editShapes(
        () =>
          mirrored(
            d,
            d.orig.map((s) =>
              s.id !== d.shape
                ? s
                : { ...s, contours: s.contours.map((c, ci) => (ci === d.c ? bendSegment(c, d.seg, d.t, delta) : c)) },
            ),
          ),
        true,
      )
      return
    }

    if (d.kind === 'symline') {
      const now = sym?.sym ?? mirror?.sym
      if (!now) return
      d.moved = true
      // An upright or level line only moves across; a slanted line or a centre goes with the pointer.
      const axis = now.kind === 'mirror' ? axisOf(now.angle) : null
      setSymPoint(axis === 'x' ? { x: q(p.x), y: now.y } : axis === 'y' ? { x: now.x, y: q(p.y) } : { x: q(p.x), y: q(p.y) })
      return
    }
    if (d.kind === 'symband' && sym?.band) {
      d.moved = true
      const v = sym.sym.kind === 'mirror' && axisOf(sym.sym.angle) === 'x' ? q(p.y) : q(p.x)
      sym.setBand(d.edge === 0 ? [v, sym.band[1]] : [sym.band[0], v])
      return
    }

    if (d.kind === 'marquee' && selectMode === 'lasso') {
      d.moved = true
      const last = d.path[d.path.length - 1]
      if (Math.hypot(p.x - last.x, p.y - last.y) > 2 * u) d.path.push(p)
      setLasso([...d.path])
      return
    }
    if (d.kind === 'marquee') {
      d.moved = true
      setMarquee({
        x: Math.min(d.start.x, p.x),
        y: Math.min(d.start.y, p.y),
        w: Math.abs(p.x - d.start.x),
        h: Math.abs(p.y - d.start.y),
      })
      return
    }

    if (d.kind === 'move') {
      const rawX = p.x - d.start.x
      const rawY = p.y - d.start.y
      let dx = q(rawX)
      let dy = q(rawY)
      const lock = { x: false, y: false }
      if (centerSnap && d.box && !e.metaKey && !e.ctrlKey) {
        const pull = CENTER_PULL_PX * u
        const toX = size / 2 - (d.box.x + d.box.w / 2)
        const toY = size / 2 - (d.box.y + d.box.h / 2)
        if (Math.abs(rawX - toX) < pull) {
          dx = toX
          lock.x = true
        }
        if (Math.abs(rawY - toY) < pull) {
          dy = toY
          lock.y = true
        }
      }
      setCentered(lock)
      const hits = { x: [] as number[], y: [] as number[] }
      if (d.box && !e.metaKey && !e.ctrlKey) {
        const pad = bandPad(d.orig.filter((s) => d.ids.has(s.id)))
        const b = d.box
        const edge = (lo: number, len: number, raw: number, delta: number, list: number[]) => {
          const l = toSafe(lo + raw, NaN, pad, list)
          if (list.length) return l - lo
          const r = toSafe(lo + len + raw, NaN, pad, list)
          return list.length ? r - lo - len : delta
        }
        if (!lock.x) dx = edge(b.x, b.w, rawX, dx, hits.x)
        if (!lock.y) dy = edge(b.y, b.h, rawY, dy, hits.y)
      }
      setSafe(hits)
      if (!d.moved && !dx && !dy) return
      touch(d)
      ed.editShapes(() => d.orig.map((s) => (d.ids.has(s.id) ? mapPoints(s, (a) => ({ x: a.x + dx, y: a.y + dy })) : s)), true)
      return
    }

    if (d.kind === 'rotate') {
      let deg = ((Math.atan2(p.y - d.center.y, p.x - d.center.x) - d.a0) * 180) / Math.PI
      deg = ((deg + 540) % 360) - 180
      // 15° steps keep angles consistent across a set; Alt allows single degrees.
      deg = e.altKey ? Math.round(deg) : Math.round(deg / 15) * 15
      if (!d.moved && !deg) return
      touch(d)
      setTurn({ at: p, deg })
      const moving = d.orig.filter((s) => d.ids.has(s.id))
      const turned = new Map(rotateShapes(moving, d.center, deg).map((s) => [s.id, s]))
      ed.editShapes(() => d.orig.map((s) => turned.get(s.id) ?? s), true)
      return
    }

    if (d.kind === 'resize') {
      touch(d)
      const [hx, hy] = HANDLES[d.handle]
      const b = d.box
      const ax = hx < 0 ? b.x + b.w : b.x
      const ay = hy < 0 ? b.y + b.h : b.y
      const cx = hx < 0 ? b.x : b.x + b.w
      const cy = hy < 0 ? b.y : b.y + b.h
      const hits = { x: [] as number[], y: [] as number[] }
      const pad = bandPad(d.orig.filter((s) => d.ids.has(s.id)))
      // A turned shape is measured in its own turned-back space; the band is upright, so it
      // only snaps upright shapes.
      const pl = d.turned ? rotatePt(p, d.turned.pivot, -d.turned.angle) : p
      const ex = d.turned || e.metaKey || e.ctrlKey ? q(pl.x) : toSafe(p.x, q(p.x), pad, hits.x)
      const ey = d.turned || e.metaKey || e.ctrlKey ? q(pl.y) : toSafe(p.y, q(p.y), pad, hits.y)
      setSafe({ x: hx ? hits.x : [], y: hy ? hits.y : [] })
      let sx = hx && cx !== ax ? (ex - ax) / (cx - ax) : 1
      let sy = hy && cy !== ay ? (ey - ay) / (cy - ay) : 1
      if (e.shiftKey && hx && hy) {
        const k = Math.max(Math.abs(sx), Math.abs(sy))
        sx = Math.sign(sx || 1) * k
        sy = Math.sign(sy || 1) * k
      }
      let locked = false
      if (!e.shiftKey && !e.metaKey && !e.ctrlKey && b.w > 0.01 && b.h > 0.01) {
        let w = b.w * sx
        let h = b.h * sy
        // Only corner handles pull width and height together. A side handle changes one
        // dimension, and jumping it to match the other felt like the shape grabbing a size.
        if (hx && hy) [w, h, locked] = evenUp(w, h, false)
        sx = w / b.w
        sy = h / b.h
      }
      const evenAt = { x: ax + (cx - ax) * sx, y: ay + (cy - ay) * sy }
      setEven(locked ? { at: d.turned ? rotatePt(evenAt, d.turned.pivot, d.turned.angle) : evenAt, label: 'W = H' } : null)
      const t = d.turned
      ed.editShapes(
        () =>
          d.orig.map((s) =>
            !d.ids.has(s.id)
              ? s
              : t
                ? scaleTurned(s, t, sx, sy, { x: ax, y: ay })
                : mapPoints(s, (a) => ({ x: ax + (a.x - ax) * sx, y: ay + (a.y - ay) * sy })),
          ),
        true,
      )
      return
    }

    if (d.kind === 'nodes') {
      const target = { x: d.grabbed.x + p.x - d.start.x, y: d.grabbed.y + p.y - d.start.y }
      // ⌘ (Ctrl) drags freely: no grid, no magnets, for the last nudge of a pose.
      const { pt, hit, edge, safe: banded } =
        e.metaKey || e.ctrlKey
          ? { pt: fine(target), hit: null, edge: false, safe: { x: [] as number[], y: [] as number[] } }
          : snapPoint(
              target,
              (h) => d.keys.has(nodeKey(h.shape, h.c, h.n)),
              (id) => [...d.keys].some((k) => k.startsWith(`${id}:`)),
            )
      const dx = pt.x - d.grabbed.x
      const dy = pt.y - d.grabbed.y
      if (!d.moved && !dx && !dy) return
      touch(d)
      setMagnet(hit || edge ? pt : null)
      setSafe(banded ?? { x: [], y: [] })
      const mv = (a: Pt) => ({ x: a.x + dx, y: a.y + dy })
      ed.editShapes(
        () =>
          mirrored(
            d,
            d.orig.map((s) =>
              [...d.keys].some((k) => k.startsWith(`${s.id}:`))
                ? {
                    ...s,
                    contours: s.contours.map((c, ci) => ({
                      ...c,
                      nodes: c.nodes.map((n, ni) =>
                        d.keys.has(nodeKey(s.id, ci, ni)) ? { ...n, ...mv(n), in: n.in && mv(n.in), out: n.out && mv(n.out) } : n,
                      ),
                    })),
                  }
                : s,
            ),
          ),
        true,
      )
      return
    }

    if (d.kind === 'bez') {
      touch(d)
      const r = parseKey(d.key)
      // ⌘ (Ctrl) drags the handle freely, off the grid.
      const was = d.orig.find((s) => s.id === r.shape)?.contours[r.c]?.nodes[r.n]?.[d.which]
      const target = was ? { x: was.x + p.x - d.start.x, y: was.y + p.y - d.start.y } : p
      const pt = e.metaKey || e.ctrlKey ? fine(target) : grid(target)
      ed.editShapes(
        () =>
          mirrored(d, d.orig.map((s) =>
            s.id !== r.shape
              ? s
              : {
                  ...s,
                  contours: s.contours.map((c, ci) =>
                    ci !== r.c
                      ? c
                      : {
                          ...c,
                          nodes: c.nodes.map((n, ni) => {
                            if (ni !== r.n) return n
                            const other = d.which === 'in' ? 'out' : 'in'
                            const twin = e.altKey || !n[other] ? n[other] : { x: 2 * n.x - pt.x, y: 2 * n.y - pt.y }
                            return { ...n, [d.which]: pt, [other]: twin }
                          }),
                        },
                  ),
                },
          )),
        true,
      )
      return
    }

    if (d.kind === 'penHandle') {
      if (Math.hypot(p.x - d.start.x, p.y - d.start.y) < 4 * u) return
      const a = d.start
      ed.editShapes(
        (all) =>
          all.map((s) =>
            s.id !== d.shape
              ? s
              : {
                  ...s,
                  contours: s.contours.map((c, ci) =>
                    ci !== d.c
                      ? c
                      : {
                          ...c,
                          nodes: c.nodes.map((n, ni) =>
                            ni === d.n ? { ...n, out: grid(p), in: d.n === 0 ? undefined : { x: 2 * a.x - q(p.x), y: 2 * a.y - q(p.y) } } : n,
                          ),
                        },
                  ),
                },
          ),
        true,
      )
      return
    }

    if (d.kind === 'create') {
      const banded = d.tool === 'line' ? { pt: grid(p), hits: { x: [], y: [] } } : safePt(p, strokeWidth / 2)
      const end = banded.pt
      setSafe(banded.hits)
      if (end.x === d.start.x && end.y === d.start.y && !d.moved) return
      touch(d)
      let w = end.x - d.start.x
      let h = end.y - d.start.y
      if (e.shiftKey && d.tool !== 'line') {
        const k = Math.max(Math.abs(w), Math.abs(h))
        w = Math.sign(w || 1) * k
        h = Math.sign(h || 1) * k
      }
      if (d.tool !== 'line') {
        const [ew, eh, locked] = evenUp(w, h, e.shiftKey || e.metaKey || e.ctrlKey)
        w = ew
        h = eh
        const evenLabel = d.tool === 'ellipse' ? 'Circle' : d.tool === 'rect' ? 'Square' : 'W = H'
        setEven(locked ? { at: { x: d.start.x + w, y: d.start.y + h }, label: evenLabel } : null)
      }
      if (d.tool === 'line' && !e.shiftKey) {
        const snapped = snapPoint(p, (hh) => hh.shape === d.id, (id) => id === d.id)
        const nodeOrEdge = snapped.hit || snapped.edge
        setMagnet(nodeOrEdge ? snapped.pt : null)
        if (nodeOrEdge) {
          w = snapped.pt.x - d.start.x
          h = snapped.pt.y - d.start.y
        }
      }
      if (e.shiftKey && d.tool === 'line') {
        if (Math.abs(w) > Math.abs(h) * 2) h = 0
        else if (Math.abs(h) > Math.abs(w) * 2) w = 0
        else h = Math.sign(h || 1) * Math.abs(w)
      }
      const rect: Box = { x: Math.min(d.start.x, d.start.x + w), y: Math.min(d.start.y, d.start.y + h), w: Math.abs(w), h: Math.abs(h) }
      const made =
        d.tool === 'rect'
          ? makeRect(rect)
          : d.tool === 'ellipse'
            ? makeEllipse(rect)
            : d.tool === 'shape'
              ? makeShape(preset.type, preset.v, rect)
              : makeLine(d.start, { x: d.start.x + w, y: d.start.y + h })
      if (d.id) made.id = d.id
      else d.id = made.id
      ed.editShapes(() => [...d.orig, made], true)
    }
  }

  const onUp = (e: RPE<SVGSVGElement>) => {
    const d = drag.current
    drag.current = null
    setMagnet(null)
    setEven(null)
    setTurn(null)
    setSafe({ x: [], y: [] })
    setCentered({ x: false, y: false })
    svgRef.current?.releasePointerCapture?.(e.pointerId)
    if (!d) return
    if (d.kind === 'move' && d.clearOnClick && !d.moved) setSel(EMPTY)
    if (d.kind === 'bend' && !d.moved) {
      const key = `${d.shape}:${d.c}:${d.seg}`
      const had = d.additive ? (sel.segs ?? []) : []
      setSel({ shapes: [d.shape], nodes: [], segs: had.includes(key) ? had.filter((k) => k !== key) : [...had, key] })
    }
    if (d.kind === 'marquee' && d.moved && (marquee || selectMode === 'lasso')) {
      const poly = selectMode === 'lasso' ? d.path : null
      const m = marquee
      // A rectangle picks what it touches; a lasso picks what it goes round.
      const pointIn = (x: number, y: number) =>
        poly ? poly.length > 2 && inPolygon({ x, y }, poly) : !!m && x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h
      const boxIn = (b: Box) =>
        poly
          ? pointIn(b.x + b.w / 2, b.y + b.h / 2) && [[b.x, b.y], [b.x + b.w, b.y], [b.x + b.w, b.y + b.h], [b.x, b.y + b.h]].filter(([x, y]) => pointIn(x, y)).length >= 2
          : !!m && b.x <= m.x + m.w && b.x + b.w >= m.x && b.y <= m.y + m.h && b.y + b.h >= m.y
      const merge = (had: string[], got: string[]) =>
        d.mode === 'add' ? [...new Set([...had, ...got])] : d.mode === 'remove' ? had.filter((k) => !got.includes(k)) : got
      if (tool === 'node') {
        const nodes: string[] = []
        shapes.filter((s) => !s.locked && !s.hidden).forEach((s) =>
          s.contours.forEach((c, ci) =>
            c.nodes.forEach((n, ni) => {
              if (pointIn(n.x, n.y)) nodes.push(nodeKey(s.id, ci, ni))
            }),
          ),
        )
        const picked = merge(sel.nodes, nodes)
        const ids = new Set(picked.map((k) => parseKey(k).shape))
        setSel({ shapes: [...new Set([...(d.mode === 'replace' ? [] : sel.shapes), ...ids])], nodes: picked })
      } else {
        const hits = shapes.filter((s) => {
          if (s.locked || s.hidden) return false
          const b = boundsOf([s])
          return b && boxIn(b)
        })
        setSel({ shapes: merge([...selectedIds], hits.map((s) => s.id)), nodes: [] })
      }
    }
    setLasso(null)
    setMarquee(null)
    if (d.kind === 'create' && d.id) {
      setSel({ shapes: [d.id], nodes: [] })
      setTool('select')
    }
  }

  const onDouble = (e: React.MouseEvent<SVGSVGElement>) => {
    // Pointer capture retargets the event, so look up what is really under the cursor.
    const el = document.elementFromPoint(e.clientX, e.clientY) as SVGElement | null
    const data = el?.dataset ?? {}
    if (tool === 'select' && data.shape) {
      if (!inGroup && shapes.find((s) => s.id === data.shape)?.bool) {
        onEnterGroup(data.shape)
        return
      }
      setSel({ shapes: [data.shape], nodes: [] })
      setTool('node')
      return
    }
    // A cut-out's hole has no ink to hit, so anywhere inside a selected combination opens it.
    if (tool === 'select' && !inGroup && data.selbody && selected.length === 1 && selected[0].bool) {
      onEnterGroup(selected[0].id)
      return
    }
    if (tool === 'select' && inGroup && !data.selbody && !data.bbox && !data.rotate) {
      onExitGroup()
      return
    }
    if (tool !== 'node') return
    if (data.node) {
      const r = parseKey(data.node)
      ed.editShapes((all) =>
        all.map((s) =>
          s.id !== r.shape ? s : { ...s, contours: s.contours.map((c, i) => (i === r.c ? toggleSmooth(c, r.n) : c)) },
        ),
      )
      return
    }
    if (data.shape) {
      const s = shapes.find((x) => x.id === data.shape)
      const hit = s && nearestOnShape(s, toPt(e))
      if (!s || !hit) return
      ed.editShapes((all) =>
        all.map((x) =>
          x.id !== s.id ? x : { ...x, contours: x.contours.map((c, i) => (i === hit.c ? insertNode(c, hit.seg, hit.t) : c)) },
        ),
      )
      setSel({ shapes: [s.id], nodes: [] })
    }
  }

  const lines = []
  for (let i = 0; i <= size; i++) {
    const major = i % (size >= 32 ? 8 : 4) === 0
    const cls = major ? 'grid-major' : 'grid-minor'
    lines.push(<line key={`v${i}`} className={cls} x1={i} y1={0} x2={i} y2={size} />)
    lines.push(<line key={`h${i}`} className={cls} x1={0} y1={i} x2={size} y2={i} />)
  }

  const penContour = pen && shapes.find((s) => s.id === pen.shape)?.contours[pen.c]
  const penLast = penContour && penContour.nodes[penContour.nodes.length - 1]
  const nodeR = 4.5 * u
  const inkPad = (s: Shape) => (s.stroke ? strokeWidth / 2 : 0)
  const gaps =
    tool === 'select' && showGaps && box
      ? measureGaps(
          box,
          Math.max(...selected.map(inkPad)),
          shapes
            .filter((s) => !selectedIds.has(s.id) && !s.hidden)
            .flatMap((s) => {
              const b = boundsOf([s])
              return b ? [{ box: b, pad: inkPad(s) }] : []
            }),
          size,
        )
      : []
  const crop = margin * 0.55
  const corners: [number, number, number, number][] = [
    [0, 0, -1, -1], [size, 0, 1, -1], [size, size, 1, 1], [0, size, -1, 1],
  ]

  return (
    <div className="sheet">
      <svg
        ref={svgRef}
        className={`board tool-${tool}`}
        viewBox={`${-margin} ${-margin} ${extent} ${extent}`}
        role="application"
        aria-label={`Drawing area for the ${size} pixel version`}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={onDouble}
      >
        <rect className="paper" width={size} height={size} />
        {lines}
        {(() => {
          // A faint band where ink shouldn't go: the clear space between the icon and the edge.
          const p = edgePadding(size)
          const e = size - p
          return <path className="margin" d={`M0 0H${size}V${size}H0Z M${p} ${p}V${e}H${e}V${p}Z`} fillRule="evenodd" />
        })()}
        {keylines &&
          (() => {
            const g = keylineGuides(size)
            return (
              <g className="keylines" aria-hidden="true">
                <rect x={g.live.x} y={g.live.y} width={g.live.w} height={g.live.h} />
                <circle cx={size / 2} cy={size / 2} r={g.circle.w / 2} />
                <rect x={g.square.x} y={g.square.y} width={g.square.w} height={g.square.h} />
                <rect x={g.tall.x} y={g.tall.y} width={g.tall.w} height={g.tall.h} />
                <rect x={g.wide.x} y={g.wide.y} width={g.wide.w} height={g.wide.h} />
              </g>
            )
          })()}
        {corners.map(([x, y, a, b]) => (
          <path key={`${x}${y}`} className="crop" d={`M${x + (a * margin) / 6} ${y}h${a * crop}M${x} ${y + (b * margin) / 6}v${b * crop}`} />
        ))}

        {ink.filter((s) => !s.hidden).map((s) =>
          s.fill && s.stroke ? (
            <g key={s.id} className="ink">
              <path d={shapeD(s)} fill="currentColor" fillRule="evenodd" stroke="none" />
              <path d={strokeD(s)} fill="none" stroke="currentColor" strokeWidth={strokeWidth} />
            </g>
          ) : (
            <path
              key={s.id}
              className="ink"
              d={shapeD(s)}
              fill={s.fill ? 'currentColor' : 'none'}
              fillRule="evenodd"
              stroke={s.stroke ? 'currentColor' : 'none'}
              strokeWidth={strokeWidth}
            />
          ),
        )}
        {inGroup &&
          shapes.map((s) => <path key={`piece-${s.id}`} className="piece" d={shapeD(s)} />)}
        {tool === 'select' && box && (
          <rect data-selbody="1" className="selbody" x={box.x} y={box.y} width={box.w} height={box.h} />
        )}
        {/* Clicks on insides first, then every edge on top of them: an outline always wins
            over another shape's filled inside, so a small shape sitting inside a filled one
            can still be clicked and Shift-clicked. */}
        {/* Locked shapes get no hit area, so clicks fall through to whatever is under them. */}
        {shapes.map((s) =>
          s.locked || s.hidden ? null : s.fill || inGroup ? <path key={`fill-${s.id}`} data-shape={s.id} className="hit" d={shapeD(s)} fill="none" pointerEvents="fill" /> : null,
        )}
        {shapes.filter((s) => !s.locked && !s.hidden).map((s) => (
          <path
            key={s.id}
            data-shape={s.id}
            className="hit"
            d={shapeD(s)}
            fill="none"
            // Wide enough to grab: the ink for stroked shapes, a small margin for fill-only ones,
            // whose edge is just their outline (a stroke-wide band would cover neighbours).
            strokeWidth={Math.max(s.stroke ? strokeWidth : 0, 12 * u)}
            pointerEvents="stroke"
          />
        ))}

        {selected.map((s) => (
          <path key={s.id} className="outline" d={shapeD(s)} />
        ))}
        {sym && box && (() => {
          const pad = Math.max(1, size / 16)
          const g = sym.sym
          const c = { x: g.x, y: g.y }
          const axis = g.kind === 'mirror' ? axisOf(g.angle) : null
          const area = grow(box, pad)
          if (axis) {
            const x = axis === 'x'
            const at = x ? g.x : g.y
            // Along the line: the band if there is one, else the selection plus a little.
            const [a0, a1] = sym.band ? [Math.min(...sym.band), Math.max(...sym.band)] : x ? [area.y, area.y + area.h] : [area.x, area.x + area.w]
            const lo = x ? area.x : area.y
            const hi = x ? area.x + area.w : area.y + area.h
            const replaced = sym.preview === 'low' ? [at, Math.max(hi, at)] : sym.preview === 'high' ? [Math.min(lo, at), at] : null
            const rect = (from: number, to: number, cls: string, key: string) =>
              x ? <rect key={key} className={cls} x={from} y={a0} width={to - from} height={a1 - a0} /> : <rect key={key} className={cls} x={a0} y={from} width={a1 - a0} height={to - from} />
            const seg = (b0: number, b1: number, props: Record<string, string>, cls: string) =>
              x ? <line className={cls} x1={at} x2={at} y1={b0} y2={b1} {...props} /> : <line className={cls} y1={at} y2={at} x1={b0} x2={b1} {...props} />
            const edge = (v: number, i: 0 | 1) =>
              x ? <line key={`e${i}`} className="sym-edge" x1={lo} x2={hi} y1={v} y2={v} data-symband={String(i)} strokeWidth={8 * u} /> : <line key={`e${i}`} className="sym-edge vert" y1={lo} y2={hi} x1={v} x2={v} data-symband={String(i)} strokeWidth={8 * u} />
            return (
              <g className="sym-guide">
                {sym.band && rect(lo, hi, 'sym-band', 'band')}
                {replaced && rect(replaced[0], replaced[1], 'sym-replaced', 'rep')}
                {seg(a0, a1, {}, 'sym-axis')}
                {/* A wide invisible line on top, so the thin one is easy to grab. */}
                {seg(a0, a1, { 'data-symline': '1', strokeWidth: String(10 * u) }, x ? 'sym-grab' : 'sym-grab horiz')}
                {sym.band && [edge(sym.band[0], 0), edge(sym.band[1], 1)]}
              </g>
            )
          }
          const corners = boxCorners(area)
          const reach = Math.max(...corners.map((p) => dist(p, c))) + pad
          if (g.kind === 'mirror') {
            const { d, n } = lineFrame(g.angle)
            const ends = lineInBox(c, d, area, reach)
            const replaced = sym.preview ? clipSide(corners, c, n, sym.preview === 'low' ? 1 : -1) : null
            return (
              <g className="sym-guide">
                {replaced && replaced.length > 2 && <polygon className="sym-replaced" points={ptsAttr(replaced)} />}
                <line className="sym-axis" x1={ends[0].x} y1={ends[0].y} x2={ends[1].x} y2={ends[1].y} />
                <line className="sym-grab free" data-symline="1" strokeWidth={10 * u} x1={ends[0].x} y1={ends[0].y} x2={ends[1].x} y2={ends[1].y} />
              </g>
            )
          }
          // Turning: the slice borders as spokes, the kept top slice shaded while pointed at.
          const step = 360 / g.n
          const ray = (deg: number, r: number) => ({ x: c.x + r * Math.cos((deg * Math.PI) / 180), y: c.y + r * Math.sin((deg * Math.PI) / 180) })
          const slice = [c, ...Array.from({ length: 13 }, (_, i) => ray(-90 - step / 2 + (step * i) / 12, reach))]
          return (
            <g className="sym-guide">
              {sym.preview && <polygon className="sym-band" points={ptsAttr(slice)} />}
              {Array.from({ length: g.n }, (_, k) => {
                const e = ray(-90 - step / 2 + step * k, reach)
                return <line key={k} className="sym-axis" x1={c.x} y1={c.y} x2={e.x} y2={e.y} />
              })}
              <circle className="sym-centre" cx={c.x} cy={c.y} r={4 * u} />
              <circle className="sym-grab free" data-symline="1" cx={c.x} cy={c.y} r={10 * u} />
            </g>
          )
        })()}
        {mirror &&
          tool === 'node' &&
          (drag.current?.mirrors ?? liveGroups).map((grp, gi) => {
            const b = boundsOf(shapes.filter((s) => grp.ids.includes(s.id)))
            if (!b) return null
            const g = grp.m.sym
            const c = { x: g.x, y: g.y }
            const area = grow(b, 1)
            if (g.kind === 'turn') {
              const reach = Math.max(...boxCorners(area).map((p) => dist(p, c)))
              return (
                <g key={`mirror-${gi}`}>
                  {Array.from({ length: g.n }, (_, k) => {
                    const a = ((-90 + (360 * k) / g.n) * Math.PI) / 180
                    return <line key={k} className="mirror-line" x1={c.x} y1={c.y} x2={c.x + reach * Math.cos(a)} y2={c.y + reach * Math.sin(a)} />
                  })}
                  <circle className="mirror-knob" data-symline="1" cx={c.x} cy={c.y} r={4.5 * u}><title>Drag to move the centre</title></circle>
                </g>
              )
            }
            const { d } = lineFrame(g.angle)
            const ends = lineInBox(c, d, area, Math.max(area.w, area.h))
            // A knob past the end of the line moves it, so the line itself never gets in the way of points on it.
            const knob = { x: ends[1].x + d.x * 10 * u, y: ends[1].y + d.y * 10 * u }
            return (
              <g key={`mirror-${gi}`}>
                <line className="mirror-line" x1={ends[0].x} y1={ends[0].y} x2={ends[1].x} y2={ends[1].y} />
                {gi === 0 && (
                  <circle className="mirror-knob" data-symline="1" cx={knob.x} cy={knob.y} r={4.5 * u}>
                    <title>Drag to move the mirror line</title>
                  </circle>
                )}
              </g>
            )
          })}
        {tool === 'node' &&
          (sel.segs ?? []).map((key) => {
            const [id, ci, si] = key.split(':')
            const c = shapes.find((x) => x.id === id)?.contours[Number(ci)]
            const a = c?.nodes[Number(si)]
            const b = c?.nodes[(Number(si) + 1) % (c?.nodes.length ?? 1)]
            if (!a || !b) return null
            const ctl = (q: Pt) => `${q.x} ${q.y}`
            const d = a.out || b.in ? `M${ctl(a)}C${ctl(a.out ?? a)} ${ctl(b.in ?? b)} ${ctl(b)}` : `M${ctl(a)}L${ctl(b)}`
            return <path key={key} className="seg-on" d={d} />
          })}

        {safe.x.map((x) => (
          <line key={`sx${x}`} className="safe-guide" x1={x} y1={0} x2={x} y2={size} />
        ))}
        {safe.y.map((y) => (
          <line key={`sy${y}`} className="safe-guide" x1={0} y1={y} x2={size} y2={y} />
        ))}
        {centered.x && <line className="center-guide" x1={size / 2} y1={0} x2={size / 2} y2={size} />}
        {centered.y && <line className="center-guide" x1={0} y1={size / 2} x2={size} y2={size / 2} />}

        {gaps.map((g) => {
          const mid = (g.from + g.to) / 2
          const [x1, y1, x2, y2] = g.axis === 'x' ? [g.from, g.at, g.to, g.at] : [g.at, g.from, g.at, g.to]
          // Labels sit beside their line, not on it, so they stay clear of handles and each other.
          const [lx, ly] = g.axis === 'x' ? [mid, g.at - 9 * u] : [g.at + 6 * u, mid]
          const roomy = Math.abs(g.to - g.from) / u >= 18
          return (
            <g key={`${g.axis}${g.from}${g.to}`} className="gap">
              <line className={g.wall ? 'gap-line wall' : 'gap-line'} x1={x1} y1={y1} x2={x2} y2={y2} />
              {roomy && (
                <text className={`gap-label ${g.axis === 'y' ? 'side' : ''}`} x={lx} y={ly} fontSize={11 * u} strokeWidth={3 * u}>
                  {Math.round((g.to - g.from) * 100) / 100}
                </text>
              )}
            </g>
          )
        })}

        {tool === 'select' &&
          box &&
          (() => {
            // Upright shapes use their box; a turned shape uses its own box, turned with it.
            const fb = turned ? turned.box : box
            const w = (pt: Pt) => (turned ? rotatePt(pt, turned.pivot, turned.angle) : pt)
            const corners4 = [
              { x: fb.x, y: fb.y },
              { x: fb.x + fb.w, y: fb.y },
              { x: fb.x + fb.w, y: fb.y + fb.h },
              { x: fb.x, y: fb.y + fb.h },
            ].map(w)
            const top = w({ x: fb.x + fb.w / 2, y: fb.y })
            const knob = w({ x: fb.x + fb.w / 2, y: fb.y - 22 * u })
            return (
              <g>
                <polygon className="selbox" points={corners4.map((c) => `${c.x},${c.y}`).join(' ')} />
                {Object.entries(HANDLES).map(([name, [hx, hy]]) => {
                  // Side handles sit right where you'd grab a small shape's edge to move it,
                  // so they only show once there's room between the corners.
                  if ((!hx && fb.w / u < 56) || (!hy && fb.h / u < 56)) return null
                  // Side handles sit just outside the edge, so grabbing an edge always moves the
                  // shape. On the edge they were easy to grab by mistake, and dragging one across
                  // another shape stretched it to that shape's size.
                  const out = hx && hy ? 0 : 8 * u
                  const at = w({ x: fb.x + ((hx + 1) / 2) * fb.w + hx * out, y: fb.y + ((hy + 1) / 2) * fb.h + hy * out })
                  const sz = 8 * u
                  return (
                    <rect
                      key={name}
                      data-bbox={name}
                      className={`grip grip-${name}`}
                      x={at.x - sz / 2}
                      y={at.y - sz / 2}
                      width={sz}
                      height={sz}
                      transform={turned ? `rotate(${turned.angle} ${at.x} ${at.y})` : undefined}
                    />
                  )
                })}
                <line className="rotate-arm" x1={top.x} y1={top.y} x2={knob.x} y2={knob.y} />
                <circle data-rotate="1" className="rotate-knob" cx={knob.x} cy={knob.y} r={5 * u}>
                  <title>Drag to rotate in 15° steps. Hold Alt for single degrees.</title>
                </circle>
              </g>
            )
          })()}

        {tool !== 'select' &&
          selected.map((s) =>
            s.contours.map((c, ci) =>
              c.nodes.map((n, ni) => {
                const key = nodeKey(s.id, ci, ni)
                const on = sel.nodes.includes(key)
                return (
                  <g key={key}>
                    {on &&
                      (['in', 'out'] as const).map((w) =>
                        n[w] ? (
                          <g key={w}>
                            <line className="bez-arm" x1={n.x} y1={n.y} x2={n[w]!.x} y2={n[w]!.y} />
                            <circle data-bez={`${key}:${w}`} className="bez" cx={n[w]!.x} cy={n[w]!.y} r={nodeR * 0.8} />
                          </g>
                        ) : null,
                      )}
                    {lonePoints.has(key) && !drag.current?.mirrors && (
                      <circle className="node-lone" cx={n.x} cy={n.y} r={nodeR * 2}>
                        <title>No match across the mirror: edits to this point aren’t copied</title>
                      </circle>
                    )}
                    <rect
                      data-node={key}
                      className={on ? 'node on' : 'node'}
                      x={n.x - nodeR}
                      y={n.y - nodeR}
                      width={nodeR * 2}
                      height={nodeR * 2}
                    />
                  </g>
                )
              }),
            ),
          )}

        {penLast && hover && <line className="rubber" x1={penLast.x} y1={penLast.y} x2={hover.x} y2={hover.y} />}
        {magnet && <circle className="magnet" cx={magnet.x} cy={magnet.y} r={9 * u} />}
        {even && (
          <text className="gap-label" x={even.at.x + 14 * u} y={even.at.y + 14 * u} fontSize={11 * u} strokeWidth={3 * u}>
            {even.label}
          </text>
        )}
        {turn && (
          <text className="gap-label" x={turn.at.x + 14 * u} y={turn.at.y + 14 * u} fontSize={11 * u} strokeWidth={3 * u}>
            {turn.deg}°
          </text>
        )}
        {marquee && <rect className="marquee" x={marquee.x} y={marquee.y} width={marquee.w} height={marquee.h} />}
        {lasso && lasso.length > 1 && <polygon className="marquee lasso" points={lasso.map((p) => `${p.x},${p.y}`).join(' ')} />}
      </svg>
      {shapes.length === 0 && (
        <p className="empty">Drag with a shape tool or Line to start the {size} px version.</p>
      )}
    </div>
  )
}
