import { boundsOf } from './geometry'
import { shapesFor, type Icon, type LibraryStyle, type Shape } from './model'
import { rasterize } from './render'

/**
 * Whether an icon is drawn in outlines or as filled silhouettes. A library has a default, an
 * icon can say otherwise, and a drawing that says nothing is read from its shapes. Claude is
 * told which one it is, so a filled icon comes back filled.
 */
export type IconPaint = 'outline' | 'filled'

const area = (s: Shape) => {
  const b = boundsOf([s])
  return b ? Math.max(b.w * b.h, 0.25) : 0
}

/** Read from the drawing: filled when most of the ink (by area) is fill with no stroke. */
export function detectPaint(shapes: Shape[]): IconPaint | null {
  let filled = 0
  let outline = 0
  for (const s of shapes) {
    if (s.hidden || (!s.fill && !s.stroke)) continue
    if (s.fill && !s.stroke && s.contours.every((c) => c.closed)) filled += area(s)
    else outline += area(s)
  }
  if (!filled && !outline) return null
  return filled >= outline ? 'filled' : 'outline'
}

/** The icon's paint: its own setting, then what its drawing shows, then the library's, then outline. */
export function paintOf(icon: Icon, size: number, style?: LibraryStyle): IconPaint {
  return icon.paint ?? detectPaint(shapesFor(icon, size)) ?? style?.paint ?? 'outline'
}

/** The paint most of a set of icons share, for drawing new ones to match. */
export function paintOfSet(sets: Shape[][], fallback?: IconPaint): IconPaint | undefined {
  let f = 0
  let o = 0
  for (const s of sets) {
    const p = detectPaint(s)
    if (p === 'filled') f++
    else if (p === 'outline') o++
  }
  if (!f && !o) return fallback
  return f > o ? 'filled' : 'outline'
}

/** The rules Claude follows for this paint, at this size. */
export function paintRules(paint: IconPaint | undefined, size: number): string {
  if (paint === 'filled') {
    const gap = Math.max(1, Math.round(((1.5 * size) / 24) * 4) / 4)
    return [
      'This icon is FILLED: solid silhouettes, like a glyph. Every shape has "fill": true and "stroke": false. No strokes, no open lines.',
      'Draw the silhouette first: it has to read as a black shape at real size.',
      'Filled is NOT an outline icon filled in: that makes a blob and throws the detail away. Use the negative space instead: the outline drawing\'s outer edge becomes the solid, and every line or shape that sat inside it becomes a cut-out in that solid (a door, a lens, a divider line, dots).',
      `Cut inner detail out of the solid (combine with "subtract"), never draw lines on top. Cut-outs (counters) and gaps between parts are at least ${gap} px wide, or they close up. If yours has no cut-outs at all, make sure the idea really is that plain (a heart, a dot); most icons aren't.`,
      `Parts of one thing join into one solid. Separate things that touch or overlap (a limb against an object, a figure against a prop, one person in front of another) keep a gap of at least ${Math.max(1, Math.round((size / 24) * 4) / 4)} px round the front one, so both read: use the separate op, back shape first.`,
    ].join(' ')
  }
  if (paint === 'outline') return 'This icon is drawn in OUTLINES: stroked shapes at the stroke width, filled only for small dots.'
  return ''
}

/** How far Refine may take a whole icon, from tidying it to drawing it again. */
export type RefineLevel = 'tidy' | 'clean' | 'redraw'
export const REFINE_LEVELS: { id: RefineLevel; label: string; hint: string }[] = [
  { id: 'tidy', label: 'Tidy', hint: 'Same shapes, snapped to the grid, padding and size fixed' },
  { id: 'clean', label: 'Clean up', hint: 'Same silhouette, simpler paths, weight and gaps fixed' },
  { id: 'redraw', label: 'Redraw', hint: 'Same idea, drawn again from scratch' },
]
/** How much of the original ink a refine must keep, as overlap from 0 to 1. Redraw has no floor. */
export const KEEP: Record<RefineLevel, number> = { tidy: 0.85, clean: 0.7, redraw: 0 }

/**
 * How alike two drawings' silhouettes are, from 0 (nothing in common) to 1 (the same): shared
 * ink over all ink, where ink counts as shared when the other drawing has ink within half a pixel. The half pixel matters on
 * small, thin icons: snapping a 16 px icon to the grid shifts edges by up to a quarter pixel,
 * which a plain overlap count reads as a quarter of a thin part gone.
 */
export function overlap(a: Shape[], b: Shape[], size: number, strokeWidth: number, scale = 4): number {
  const ra = rasterize(a.filter((s) => !s.hidden), size, strokeWidth, scale, 1)
  const rb = rasterize(b.filter((s) => !s.hidden), size, strokeWidth, scale, 1)
  const w = ra.w
  const h = ra.h
  const r = Math.max(1, Math.round(scale / 2))
  // Each drawing's ink grown by the half pixel, once.
  const grow = (ink: ArrayLike<number>) => {
    const out = new Uint8Array(w * h)
    const disc: number[] = []
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (dx * dx + dy * dy <= r * r) disc.push(dx, dy)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        if (ink[y * w + x] <= 127) continue
        for (let k = 0; k < disc.length; k += 2) {
          const X = x + disc[k]
          const Y = y + disc[k + 1]
          if (X >= 0 && Y >= 0 && X < w && Y < h) out[Y * w + X] = 1
        }
      }
    return out
  }
  const nearA = grow(ra.ink)
  const nearB = grow(rb.ink)
  // Shared ink over all ink, as before, but a pixel counts as shared when both drawings have ink
  // within the half pixel of it.
  let any = 0
  let both = 0
  for (let i = 0; i < w * h; i++) {
    if (ra.ink[i] <= 127 && rb.ink[i] <= 127) continue
    any++
    if (nearA[i] && nearB[i]) both++
  }
  return any ? both / any : 1
}
