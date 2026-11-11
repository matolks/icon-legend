export type Pt = { x: number; y: number }

/** A path point. Handles are absolute coordinates. `r` is the corner radius. */
export type PathNode = { x: number; y: number; in?: Pt; out?: Pt; r: number }
export type Contour = { closed: boolean; nodes: PathNode[] }
/**
 * The recipe of a parametric shape (star, heart…): its settings, the unrotated box it
 * fills and its rotation. Dropped once the outline is edited by hand.
 */
export type ShapeGen = { type: string; v: Record<string, number>; frame: { x: number; y: number; w: number; h: number }; angle: number }
/**
 * A live combination (merge, cut out…). `contours` holds the result, so drawing and export
 * use it as is, while `children` keeps the pieces so they can still be moved and the result
 * worked out again. `op` is a BooleanOp or 'bridge'.
 */
export type ShapeBool = { op: 'unite' | 'subtract' | 'intersect' | 'exclude' | 'bridge'; children: Shape[] }
export type Shape = { id: string; contours: Contour[]; fill: boolean; stroke: boolean; gen?: ShapeGen; bool?: ShapeBool }

/** `shapes: null` means this size follows the source size automatically. */
export type Variant = { strokeWidth: number; shapes: Shape[] | null }
export type Icon = { id: string; name: string; source: number; variants: Record<number, Variant> }
export type Library = { icons: Icon[] }

/**
 * Two masters cover every size the app draws: 16 is scaled for 9–19 pt and
 * 24 for 20–30 pt, so neither is stretched by much more than 25%.
 */
export const DEFAULT_SIZES = [16, 24]
export const DEFAULT_SOURCE = 16

export const uid = () => Math.random().toString(36).slice(2, 10)

/**
 * Larger icons get a heavier stroke, but proportionally lighter so they don't look
 * bold: 16 -> 1.5 (9.4%), 24 -> 2 (8.3%), 48 -> 3.5.
 */
export function defaultStroke(size: number): number {
  const raw = 1.5 + (size - 16) * 0.0625
  return Math.max(0.25, Math.round(raw * 4) / 4)
}

export function newIcon(name = 'Untitled'): Icon {
  const variants: Record<number, Variant> = {}
  for (const s of DEFAULT_SIZES) variants[s] = { strokeWidth: defaultStroke(s), shapes: null }
  variants[DEFAULT_SOURCE].shapes = []
  return { id: uid(), name, source: DEFAULT_SOURCE, variants }
}

export function sizesOf(icon: Icon): number[] {
  return Object.keys(icon.variants).map(Number).sort((a, b) => a - b)
}

export function scaleShapes(shapes: Shape[], k: number): Shape[] {
  const p = (q?: Pt) => (q ? { x: q.x * k, y: q.y * k } : undefined)
  return shapes.map((s) => ({
    ...s,
    bool: s.bool && { ...s.bool, children: scaleShapes(s.bool.children, k) },
    gen: s.gen && { ...s.gen, frame: { x: s.gen.frame.x * k, y: s.gen.frame.y * k, w: s.gen.frame.w * k, h: s.gen.frame.h * k } },
    contours: s.contours.map((c) => ({
      ...c,
      nodes: c.nodes.map((n) => ({ x: n.x * k, y: n.y * k, in: p(n.in), out: p(n.out), r: n.r * k })),
    })),
  }))
}

export function shapesFor(icon: Icon, size: number): Shape[] {
  const own = icon.variants[size]?.shapes
  if (own) return own
  return scaleShapes(icon.variants[icon.source].shapes ?? [], size / icon.source)
}
