import { combine, outlineStroke } from './boolean'
import { knockout, offsetShape, wavyEdge, type Side } from './detail'
import { alignShapes, boundsOf, flipShapes, gridShapes, makeEllipse, makeLine, makeRect, mapPoints, pivotFor, rotateShapes, scaleAbout, shapeD, snapShapes, type Align, type Box } from './geometry'
import { uid, type Contour, type PathNode, type Shape } from './model'
import { makeFigure, makeStick, POSES, type Pose } from './figure'
import { makeShape, SPECS } from './shapes'

/**
 * A small JSON language for editing an icon's shapes. The agent answers with a list of these
 * instead of raw SVG, so every change goes through the same geometry as the editor, lands as
 * one undo step, and can be checked before it's shown. People never type it; the panel and
 * the MCP server do.
 */

type XY = [number, number]
/** A path point: [x, y], or with curve handles and a corner radius. */
export type PointSpec = XY | { x: number; y: number; in?: XY; out?: XY; r?: number }

type Paint = { fill?: boolean; stroke?: boolean }
export type ShapeSpec = Paint & { id?: string } & (
    | { kind: 'rect'; x: number; y: number; w: number; h: number; r?: number }
    | { kind: 'ellipse'; x: number; y: number; w: number; h: number }
    | { kind: 'circle'; cx: number; cy: number; r: number }
    | { kind: 'line'; from: XY; to: XY }
    | { kind: 'path'; contours: { points: PointSpec[]; closed: boolean }[] }
    | { kind: 'recipe'; type: string; params?: Record<string, number>; x: number; y: number; w: number; h: number }
    | { kind: 'figure'; pose: keyof typeof POSES | Partial<Pose>; x: number; y: number; w: number; h: number; thickness?: number; facing?: 'right' | 'left'; style?: 'filled' | 'stick'; gap?: number }
  )

export type Op =
  | { op: 'add'; shape: ShapeSpec }
  | { op: 'delete'; ids: string[] }
  | { op: 'move'; ids: string[]; dx: number; dy: number }
  | { op: 'fit'; ids: string[]; box: Box }
  | { op: 'scale'; ids: string[]; k: number; about?: XY }
  | { op: 'rotate'; ids: string[]; deg: number; about?: XY }
  | { op: 'flip'; ids: string[]; axis: 'x' | 'y'; about?: XY }
  | { op: 'paint'; ids: string[]; fill?: boolean; stroke?: boolean }
  | { op: 'radius'; ids: string[]; r: number }
  | { op: 'combine'; ids: string[]; how: 'unite' | 'subtract' | 'intersect' | 'exclude'; id?: string }
  | { op: 'align'; ids: string[]; how: Align; to?: 'canvas' | 'each-other' }
  | { op: 'mirror'; ids: string[]; axis: 'x' | 'y'; at?: number }
  | { op: 'snap'; ids?: string[]; step: number }
  | { op: 'grid'; ids?: string[]; step?: number; stroke?: number }
  | { op: 'order'; ids: string[]; to: 'front' | 'back' }
  | { op: 'separate'; ids: string[]; gap?: number; stroke?: number }
  | { op: 'wave'; ids: string[]; side?: Side; waves?: number; depth?: number }
  | { op: 'offset'; ids: string[]; by: number; stroke?: number }
  | { op: 'knockout'; ids: string[]; gap?: number; keep?: boolean; stroke?: number }
  | { op: 'label'; ids: string[]; label: string }

export const OP_NAMES = ['add', 'delete', 'move', 'fit', 'scale', 'rotate', 'flip', 'paint', 'radius', 'combine', 'align', 'mirror', 'snap', 'grid', 'order', 'separate', 'wave', 'offset', 'knockout', 'label'] as const

/** Ops that need the stroke width to find a stroked line's ink; callers fill it in when the op leaves it out. */
export const withStroke = (ops: Op[], stroke: number): Op[] =>
  ops.map((o) => ((o.op === 'grid' || o.op === 'separate' || o.op === 'offset' || o.op === 'knockout') && o.stroke === undefined ? { ...o, stroke } : o))

export type OpsResult = { shapes: Shape[]; added: string[]; errors: string[] }

const r3 = (v: number) => Math.round(v * 1000) / 1000

function contourFrom(points: PointSpec[], closed: boolean): Contour {
  const nodes: PathNode[] = points.map((p) => {
    if (Array.isArray(p)) return { x: p[0], y: p[1], r: 0 }
    return { x: p.x, y: p.y, r: p.r ?? 0, in: p.in && { x: p.in[0], y: p.in[1] }, out: p.out && { x: p.out[0], y: p.out[1] } }
  })
  return { closed, nodes }
}

/** Build a shape from a spec. Throws with a short reason the model can act on. */
export function buildFromSpec(spec: ShapeSpec): Shape {
  let s: Shape
  switch (spec.kind) {
    case 'rect':
      s = makeRect({ x: spec.x, y: spec.y, w: spec.w, h: spec.h }, spec.r ?? 0)
      break
    case 'ellipse':
      s = makeEllipse({ x: spec.x, y: spec.y, w: spec.w, h: spec.h })
      break
    case 'circle':
      s = makeEllipse({ x: spec.cx - spec.r, y: spec.cy - spec.r, w: spec.r * 2, h: spec.r * 2 })
      break
    case 'line':
      s = makeLine({ x: spec.from[0], y: spec.from[1] }, { x: spec.to[0], y: spec.to[1] })
      break
    case 'path': {
      const contours = spec.contours.filter((c) => c.points.length > 1).map((c) => contourFrom(c.points, c.closed))
      if (!contours.length) throw new Error('a path needs at least two points')
      s = { id: uid(), contours, fill: contours.every((c) => c.closed), stroke: !contours.every((c) => c.closed) }
      break
    }
    case 'recipe': {
      const spec2 = SPECS[spec.type]
      if (!spec2) throw new Error(`no recipe called "${spec.type}"; use one of ${Object.keys(SPECS).join(', ')}`)
      const v = Object.fromEntries(spec2.params.map((p) => [p.key, Math.min(p.max, Math.max(p.min, spec.params?.[p.key] ?? (p.min + p.max) / 2))]))
      s = makeShape(spec.type, v, { x: spec.x, y: spec.y, w: spec.w, h: spec.h })
      break
    }
    case 'figure': {
      const named = typeof spec.pose === 'string' ? POSES[spec.pose] : undefined
      if (typeof spec.pose === 'string' && !named) throw new Error(`no pose called "${spec.pose}"; use ${Object.keys(POSES).join(', ')} or joint angles`)
      const pose: Pose = named ?? { ...POSES.stand, ...(spec.pose as Partial<Pose>) }
      const box = { x: spec.x, y: spec.y, w: spec.w, h: spec.h }
      s = spec.style === 'stick' ? makeStick(pose, box) : makeFigure(pose, box, spec.thickness, spec.gap)
      if (spec.facing === 'left') {
        const mid = spec.x + spec.w / 2
        s = mapPoints(s, (p) => ({ x: r3(2 * mid - p.x), y: p.y }))
      }
      break
    }
    default:
      throw new Error(`unknown shape kind "${(spec as { kind: string }).kind}"`)
  }
  const box = boundsOf([s])
  if (!box || (box.w <= 0 && box.h <= 0)) throw new Error('the shape has no size')
  return { ...s, id: spec.id ?? s.id, fill: spec.fill ?? s.fill, stroke: spec.stroke ?? s.stroke }
}

/**
 * Apply ops in order. One bad op is skipped and reported; the rest still apply, so a model
 * can be told exactly what to fix. `only` limits edits to these existing shapes (a selection);
 * shapes the ops add are always editable.
 */
export function applyOps(start: Shape[], ops: Op[], size: number, only?: string[]): OpsResult {
  let shapes = start
  const added: string[] = []
  const errors: string[] = []
  const allowed = (id: string) => !only || only.includes(id) || added.includes(id)
  const canvas: Box = { x: 0, y: 0, w: size, h: size }

  ops.forEach((o, n) => {
    const fail = (why: string) => errors.push(`op ${n + 1} (${o.op}): ${why}`)
    try {
      if (o.op === 'add') {
        const s = buildFromSpec(o.shape)
        if (shapes.some((x) => x.id === s.id)) s.id = `${s.id}-${uid().slice(0, 3)}`
        shapes = [...shapes, s]
        added.push(s.id)
        return
      }
      if (o.op === 'grid') {
        const step = o.step ?? 0.5
        if (!(step > 0)) return fail('step must be above 0')
        const pick = o.ids ?? shapes.filter((s) => allowed(s.id)).map((s) => s.id)
        const blocked = pick.filter((id) => !allowed(id))
        if (blocked.length) return fail(`${blocked.join(', ')} is outside the selection`)
        const done = new Map(gridShapes(shapes.filter((s) => pick.includes(s.id)), o.stroke ?? 0, step).map((s) => [s.id, s]))
        shapes = shapes.map((s) => done.get(s.id) ?? s)
        return
      }
      if (o.op === 'snap' && !o.ids) {
        if (!(o.step > 0)) return fail('step must be above 0')
        const ids = shapes.filter((s) => allowed(s.id)).map((s) => s.id)
        const done = new Map(snapShapes(shapes.filter((s) => ids.includes(s.id)), o.step).map((s) => [s.id, s]))
        shapes = shapes.map((s) => done.get(s.id) ?? s)
        return
      }
      const ids = (o as { ids?: string[] }).ids ?? []
      const missing = ids.filter((id) => !shapes.some((s) => s.id === id))
      if (!ids.length) return fail('no ids')
      if (missing.length) return fail(`no shape with id ${missing.join(', ')}`)
      const blocked = ids.filter((id) => !allowed(id))
      if (blocked.length) return fail(`${blocked.join(', ')} is outside the selection`)
      const mine = ids.map((id) => shapes.find((s) => s.id === id)!)
      const swap = (next: Shape[]) => {
        const by = new Map(next.map((s) => [s.id, s]))
        shapes = shapes.map((s) => by.get(s.id) ?? s)
      }
      const pivot = (about?: XY) => (about ? { x: about[0], y: about[1] } : pivotFor(mine))
      switch (o.op) {
        case 'delete':
          shapes = shapes.filter((s) => !ids.includes(s.id))
          return
        case 'move':
          return swap(mine.map((s) => mapPoints(s, (p) => ({ x: r3(p.x + o.dx), y: r3(p.y + o.dy) }))))
        case 'fit': {
          const b = boundsOf(mine)
          if (!b || !(o.box.w > 0) || !(o.box.h > 0)) return fail('box needs a width and height above 0')
          const sx = b.w ? o.box.w / b.w : 1
          const sy = b.h ? o.box.h / b.h : 1
          return swap(mine.map((s) => mapPoints(s, (p) => ({ x: r3(o.box.x + (p.x - b.x) * sx), y: r3(o.box.y + (p.y - b.y) * sy) }))))
        }
        case 'scale':
          if (!(o.k > 0)) return fail('k must be above 0')
          return swap(mine.map((s) => scaleAbout(s, o.k, pivot(o.about))))
        case 'rotate':
          return swap(rotateShapes(mine, pivot(o.about), o.deg))
        case 'flip':
          return swap(flipShapes(mine, pivot(o.about), o.axis))
        case 'paint':
          return swap(mine.map((s) => ({ ...s, fill: o.fill ?? s.fill, stroke: o.stroke ?? s.stroke })))
        case 'radius':
          return swap(mine.map((s) => ({ ...s, contours: s.contours.map((c) => ({ ...c, nodes: c.nodes.map((nd) => ({ ...nd, r: Math.max(0, o.r) })) })) })))
        case 'separate': {
          // ids: back first, then the parts in front of it. Each front part, grown by the gap,
          // is cut out of the back one, so they stay apart where they touch. Both are kept.
          if (mine.length < 2) return fail('separate needs the back shape and at least one in front')
          const gap = o.gap ?? 1
          if (!(gap > 0)) return fail('gap must be above 0')
          const sw = o.stroke ?? 0
          const [back, ...front] = mine
          const ink = (x: Shape) => (x.stroke && sw > 0 ? outlineStroke(x, sw) : { ...x, fill: true, stroke: false })
          const grown = front.map((f) => ink(f)).flatMap((f) => (f ? [outlineStroke({ ...f, fill: true, stroke: true }, gap * 2) ?? f] : []))
          const base = ink(back)
          const cut = base && grown.length ? combine([base, ...grown], 'subtract') : null
          if (!cut) return fail('nothing was left of the back shape')
          return swap([{ ...cut, id: back.id, fill: true, stroke: false }])
        }
        case 'label': {
          const label = typeof o.label === 'string' ? o.label.trim().slice(0, 40) : ''
          return swap(mine.map((s) => (label ? { ...s, label } : (({ label: _l, ...rest }) => rest)(s))))
        }
        case 'wave': {
          try {
            return swap(mine.map((s) => wavyEdge(s, { side: o.side, waves: o.waves, depth: o.depth })))
          } catch (e) {
            return fail((e as Error).message)
          }
        }
        case 'offset': {
          if (!Number.isFinite(o.by) || Math.abs(o.by) > size / 2) return fail('by must be a number of px, like 0.5 or -0.5')
          const made = mine.map((s) => offsetShape(s, o.by, o.stroke ?? 0))
          if (made.some((m) => !m)) return fail('nothing was left after shrinking')
          return swap(made as Shape[])
        }
        case 'knockout': {
          // ids: the shape to cut first, then the shapes to cut out of it.
          if (mine.length < 2) return fail('knockout needs the shape to cut and at least one shape to cut out')
          const gap = o.gap ?? 0
          if (!(gap >= 0)) return fail('gap must be 0 or more')
          const [target, ...cutters] = mine
          const made = knockout(target, cutters, gap, o.stroke ?? 0)
          if (!made) return fail('nothing was left of the shape')
          if (o.keep) return swap([made])
          swap([made])
          shapes = shapes.filter((s) => !cutters.some((c) => c.id === s.id))
          return
        }
        case 'combine': {
          if (mine.length < 2) return fail('combine needs two or more shapes')
          // Listed order is bottom to top, as the editor draws them.
          const made = combine(mine, o.how)
          if (!made) return fail('nothing was left after combining')
          const id = o.id ?? made.id
          const at = shapes.findIndex((s) => ids.includes(s.id))
          const rest = shapes.filter((s) => !ids.includes(s.id))
          rest.splice(Math.min(at, rest.length), 0, { ...made, id })
          shapes = rest
          added.push(id)
          return
        }
        case 'align':
          return swap(alignShapes(mine, o.how, o.to === 'each-other' ? boundsOf(mine)! : canvas))
        case 'mirror': {
          const b = boundsOf(mine)!
          const at = o.at ?? (o.axis === 'x' ? size / 2 : size / 2)
          const copies = flipShapes(mine, o.axis === 'x' ? { x: at, y: b.y } : { x: b.x, y: at }, o.axis).map((s) => ({ ...s, id: `${s.id}-m` }))
          shapes = [...shapes, ...copies]
          added.push(...copies.map((s) => s.id))
          return
        }
        case 'snap':
          if (!(o.step > 0)) return fail('step must be above 0')
          return swap(snapShapes(mine, o.step))
        case 'order': {
          const rest = shapes.filter((s) => !ids.includes(s.id))
          shapes = o.to === 'front' ? [...rest, ...mine] : [...mine, ...rest]
          return
        }
        default:
          return fail(`unknown op; use one of ${OP_NAMES.join(', ')}`)
      }
    } catch (e) {
      fail((e as Error).message)
    }
  })
  return { shapes, added, errors }
}

/** What a shape is, in a line a model can read: kind, box, paint and its outline. */
export function describeShapes(shapes: Shape[]): { id: string; label?: string; kind: string; box: Box | null; fill: boolean; stroke: boolean; d: string }[] {
  return shapes.map((s) => ({
    id: s.id,
    ...(s.label ? { label: s.label } : {}),
    kind: s.bool ? `combined (${s.bool.op})` : s.gen ? `recipe:${s.gen.type}` : s.contours.every((c) => c.closed) ? 'closed path' : 'open path',
    box: boundsOf([s]) && (Object.fromEntries(Object.entries(boundsOf([s])!).map(([k, v]) => [k, r3(v)])) as Box),
    fill: s.fill,
    stroke: s.stroke,
    d: shapeD(s),
  }))
}
