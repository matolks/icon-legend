import type { Theme } from './theme'
import type { Usage } from './usage'
export type Pt = { x: number; y: number }

/**
 * A path point. Handles are absolute coordinates. `r` is the corner radius. `arc` marks the
 * two ends of a rounded corner that was kept as a curve when one of its sides was removed.
 */
export type PathNode = { x: number; y: number; in?: Pt; out?: Pt; r: number; arc?: boolean }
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
/** `line` (a cut-out only): cut along the top pieces' outlines, this wide, instead of their whole area. */
/** `gap` (a cut-out only): keep the top pieces and leave this much clear space round them. */
export type ShapeBool = { op: 'unite' | 'subtract' | 'intersect' | 'exclude' | 'bridge'; children: Shape[]; line?: number; gap?: number }
/**
 * How far a shape has been turned in total, and the point it turns around. The point moves
 * with the shape, so turning it back always lands where it started.
 */
export type ShapeTurn = { angle: number; x: number; y: number }
/**
 * `locked` shapes can't be clicked, drag-selected or moved; they still show and snap.
 * `hidden` shapes aren't drawn on the canvas and can't be touched or snapped to, but still
 * export and preview: hiding is a way to work around them, not to leave them out.
 */
/** `label` names the part the shape draws (top bun, lettuce), for refining part by part. */
export type Shape = { id: string; contours: Contour[]; fill: boolean; stroke: boolean; gen?: ShapeGen; bool?: ShapeBool; turn?: ShapeTurn; locked?: boolean; hidden?: boolean; label?: string }

/** `shapes: null` means this size follows the source size automatically. */
export type Variant = { strokeWidth: number; shapes: Shape[] | null }
/** `tags` group icons on Home, so the library can be filtered. */
/** `variantOf`: the id of the icon this is a variation of (Bell off of Bell). Grouped under it. */
export type Icon = {
  id: string
  name: string
  source: number
  variants: Record<number, Variant>
  tags?: string[]
  variantOf?: string
  /** Outline or filled for this icon, when it differs from what its drawing shows. Missing: read from the drawing. */
  paint?: 'outline' | 'filled'
}
/** `tagColors` holds the colours picked for tags; a tag without one gets a steady default from {@link tagColor}. */
/**
 * How a library draws: which sizes every icon gets and the stroke at each. Missing values
 * fall back to DEFAULT_SIZES and defaultStroke.
 */
export type LibraryStyle = {
  sizes?: number[]
  strokes?: Record<string, number>
  themes?: Theme[]
  /** Radius of rounded corners at 24 px, scaled for other sizes. Sharp corners stay sharp. */
  corner?: number
  /** How open line ends and corners are drawn. Missing means round. */
  ends?: LineEnd
  joins?: LineJoin
  /** Closed shapes drawn as outlines or filled. Missing means as drawn. */
  paint?: 'outline' | 'filled'
  /** Clear space kept at each edge, at 24 px, scaled for other sizes. */
  padding?: number
  /** How much detail Claude aims for when drawing. Changes no existing icon. */
  detail?: 'low' | 'medium' | 'high'
  /** Icons Claude matches first, by id: three or four approved ones. */
  references?: string[]
  /** Once approved, the style changes only through the Style panel, never from Claude or the MCP. */
  locked?: boolean
  /** The person's own words on the look ("friendly, no text inside icons"), sent with every drawing. */
  notes?: string
  /** What the library is for and anything else to keep in mind, sent with every drawing. */
  about?: string
  /** Icons the person marked fine as is in the Style check, by id, with the kinds of issue they had then. */
  fine?: Record<string, string>
  /** How apps should place the icons: size per place, tap area, label gap, selected state. */
  usage?: Usage
}
export type LineEnd = 'round' | 'square' | 'butt'
export type LineJoin = 'round' | 'miter' | 'bevel'

export type Library = {
  icons: Icon[]
  tagColors?: Record<string, string>
  /** Set once a library is one of several (see libraries.ts). Older files have none. */
  id?: string
  name?: string
  style?: LibraryStyle
  updatedAt?: string
}

/** Colours a tag can take: distinct from each other and readable as small dots on the pale cards. */
export const TAG_COLORS = ['#c9006a', '#e0561b', '#d39a00', '#2e7d4f', '#0f8f8a', '#2f6fd1', '#6b4fd3', '#8a5a3c', '#4f5a5f']

/** Text colour that reads on a tag colour filled in solid: white on dark colours, ink on light ones. */
export function onTagColor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return lum > 0.3 ? '#14181b' : '#ffffff'
}

/** A tag's colour: the one picked for it, or one chosen from its name so it stays the same. */
export function tagColor(tag: string, picked?: Record<string, string>): string {
  if (picked?.[tag]) return picked[tag]
  let h = 0
  for (const c of tag) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return TAG_COLORS[h % TAG_COLORS.length]
}

/**
 * Two masters cover every size the app draws: 16 is scaled for 9–19 pt and
 * 24 for 20–30 pt, so neither is stretched by much more than 25%.
 */
export const DEFAULT_SIZES = [16, 24]
export const DEFAULT_SOURCE = 16

export const uid = () => Math.random().toString(36).slice(2, 10)

/**
 * The stroke a size gets unless its library says otherwise: 1/16 of the canvas, rounded to
 * ¼, so 16 -> 1, 24 -> 1.5, 32 -> 2, 48 -> 3. Every size keeps the same weight to the eye.
 */
export function defaultStroke(size: number): number {
  const raw = 1 + (size - 16) * 0.0625
  return Math.max(0.25, Math.round(raw * 4) / 4)
}

/** The sizes a library gives every new icon, smallest first. */
export function styleSizes(style?: LibraryStyle): number[] {
  const ok = (style?.sizes ?? []).filter((n) => Number.isInteger(n) && n >= 8 && n <= 256)
  return ok.length ? [...new Set(ok)].sort((a, b) => a - b) : DEFAULT_SIZES
}

/** The stroke a library draws a size with: its own table first, then the default. */
export function styleStroke(style: LibraryStyle | undefined, size: number): number {
  const v = style?.strokes?.[size]
  return typeof v === 'number' && v > 0 ? v : defaultStroke(size)
}

export function newIcon(name = 'Untitled', style?: LibraryStyle): Icon {
  const sizes = styleSizes(style)
  const variants: Record<number, Variant> = {}
  for (const s of sizes) variants[s] = { strokeWidth: styleStroke(style, s), shapes: null }
  const source = sizes.includes(DEFAULT_SOURCE) ? DEFAULT_SOURCE : sizes[0]
  variants[source].shapes = []
  return { id: uid(), name, source, variants }
}

/**
 * Give an icon every size its library lists, each a copy of the main drawing. Sizes it already
 * has, and their drawings and strokes, are left alone; nothing is removed.
 */
export function withStyleSizes(icon: Icon, style?: LibraryStyle): Icon {
  const missing = styleSizes(style).filter((s) => !icon.variants[s])
  if (!missing.length) return icon
  const variants = { ...icon.variants }
  for (const s of missing) variants[s] = { strokeWidth: styleStroke(style, s), shapes: null }
  return { ...icon, variants }
}

export function sizesOf(icon: Icon): number[] {
  return Object.keys(icon.variants).map(Number).sort((a, b) => a - b)
}

export function scaleShapes(shapes: Shape[], k: number): Shape[] {
  const p = (q?: Pt) => (q ? { x: q.x * k, y: q.y * k } : undefined)
  return shapes.map((s) => ({
    ...s,
    bool: s.bool && { ...s.bool, children: scaleShapes(s.bool.children, k), ...(s.bool.line ? { line: s.bool.line * k } : {}), ...(s.bool.gap ? { gap: s.bool.gap * k } : {}) },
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

/**
 * Give size `at` these shapes. Sizes either copy the main drawing (`icon.source`) or have
 * their own, and editing a size only ever changes that size:
 * - Editing a copy gives it its own drawing; the main drawing stays as it was.
 * - While the main drawing is still empty, the first size you draw on becomes the main one,
 *   so the other sizes copy whatever you start drawing.
 */
export function withShapes(icon: Icon, at: number, shapes: Shape[]): Icon {
  let i = icon
  const startingHere = at !== i.source && i.variants[at]?.shapes === null && shapesFor(i, i.source).length === 0
  if (startingHere) i = { ...i, source: at, variants: { ...i.variants, [i.source]: { ...i.variants[i.source], shapes: null } } }
  return { ...i, variants: { ...i.variants, [at]: { ...i.variants[at], shapes } } }
}

/**
 * Make size `at` take the drawing of size `from`. Copying the main drawing just links `at`
 * to it again. Copying onto the main drawing makes `from` the main one and links `at` to it.
 * Anything else copies `from`'s drawing, scaled, as `at`'s own.
 */
export function copySize(icon: Icon, at: number, from: number): Icon {
  if (at === from || !icon.variants[at] || !icon.variants[from]) return icon
  const v = icon.variants
  if (from === icon.source) {
    const w = Math.round(((v[from].strokeWidth * at) / from) * 100) / 100
    return { ...icon, variants: { ...v, [at]: { ...v[at], shapes: null, strokeWidth: w } } }
  }
  if (at === icon.source) {
    return { ...icon, source: from, variants: { ...v, [from]: { ...v[from], shapes: shapesFor(icon, from) }, [at]: { ...v[at], shapes: null } } }
  }
  return { ...icon, variants: { ...v, [at]: { ...v[at], shapes: scaleShapes(shapesFor(icon, from), at / from) } } }
}

/**
 * Set a size's stroke width. Setting it on the main drawing carries it, in proportion, to
 * every size that copies that drawing: their shapes are the main ones scaled, so their
 * strokes have to scale too or lines drift thinner or thicker than filled shapes.
 * A size with its own drawing keeps its own stroke.
 */
export function withStroke(icon: Icon, at: number, w: number): Icon {
  const variants = { ...icon.variants, [at]: { ...icon.variants[at], strokeWidth: w } }
  if (at === icon.source) {
    for (const key of Object.keys(icon.variants)) {
      const s = Number(key)
      if (s !== at && icon.variants[s].shapes === null) {
        variants[s] = { ...icon.variants[s], strokeWidth: Math.round(((w * s) / at) * 100) / 100 }
      }
    }
  }
  return { ...icon, variants }
}
