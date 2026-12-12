import { blobCheck, toFilled } from './filled'
import { boundsOf, inkSpread, mapPoints, scaleAbout } from './geometry'
import { shapesFor, sizesOf, styleSizes, styleStroke, withStyleSizes, type Icon, type Library, type LibraryStyle, type LineEnd, type LineJoin, type Shape } from './model'

/**
 * A library's look beyond sizes: corner radius, line ends and joins, outline or filled,
 * clear space at the edge and how much detail to draw. Corner and padding are given at 24 px
 * and scale with the canvas, like the stroke does.
 */

export type LookField = 'strokes' | 'corner' | 'ends' | 'joins' | 'paint' | 'padding' | 'detail'
export const LOOK_FIELDS: LookField[] = ['strokes', 'corner', 'ends', 'joins', 'paint', 'padding', 'detail']

const BASE = 24
const r2 = (n: number) => Math.round(n * 100) / 100
/** A 24 px measure at another canvas size. */
export const atSize = (v: number, size: number) => r2((v * size) / BASE)
const to24 = (v: number, size: number) => (v * BASE) / size

export function lineEnds(style?: LibraryStyle): { cap: LineEnd; join: LineJoin } {
  return { cap: style?.ends ?? 'round', join: style?.joins ?? 'round' }
}

/** CSS variables that draw strokes with the library's ends, for the canvas and thumbnails. */
export function endsVars(style?: LibraryStyle): Record<string, string> {
  const { cap, join } = lineEnds(style)
  return { '--cap': cap, '--join': join }
}

/** The fields of `next` copied over `style`; the rest of `style` stays. */
export function mergeLook(style: LibraryStyle | undefined, next: LibraryStyle, fields: LookField[]): LibraryStyle {
  const out: LibraryStyle = { ...style }
  for (const f of fields) {
    if (f === 'strokes') out.strokes = { ...style?.strokes, ...next.strokes }
    else if (next[f] === undefined) delete out[f]
    else (out as Record<string, unknown>)[f] = next[f]
  }
  return out
}

// A shape whose bigger side is under this many strokes is a dot: it stays filled in an
// outline library, or it would turn into a ring.
const DOT = 3

const closed = (s: Shape) => s.contours.length > 0 && s.contours.every((c) => c.closed)
const isDot = (s: Shape, stroke: number) => {
  const b = boundsOf([s])
  return !!b && Math.max(b.w, b.h) <= stroke * DOT
}
function withCorner(s: Shape, r: number): Shape {
  return { ...s, contours: s.contours.map((c) => ({ ...c, nodes: c.nodes.map((n) => (n.r > 0 ? { ...n, r } : n)) })) }
}

/** Shrink a drawing that runs into the clear space at the edge, and nudge it back inside. */
function fitPadding(shapes: Shape[], size: number, pad: number, stroke: number): { shapes: Shape[]; k: number } {
  const b = boundsOf(shapes)
  if (!b) return { shapes, k: 1 }
  const spread = Math.max(0, ...shapes.map((s) => inkSpread(s, stroke)))
  const room = size - 2 * pad - 2 * spread
  if (room <= 0) return { shapes, k: 1 }
  const k = Math.min(1, room / Math.max(b.w, 0.001), room / Math.max(b.h, 0.001))
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 }
  let out = k < 1 ? shapes.map((s) => scaleAbout(s, k, c)) : shapes
  const nb = boundsOf(out)!
  const lo = pad + spread
  const hi = size - pad - spread
  const dx = nb.x < lo ? lo - nb.x : nb.x + nb.w > hi ? hi - (nb.x + nb.w) : 0
  const dy = nb.y < lo ? lo - nb.y : nb.y + nb.h > hi ? hi - (nb.y + nb.h) : 0
  if (Math.abs(dx) > 0.001 || Math.abs(dy) > 0.001) out = out.map((s) => mapPoints(s, (p) => ({ x: r2(p.x + dx), y: r2(p.y + dy) })))
  if (k === 1 && !dx && !dy) return { shapes, k }
  return { shapes: out, k }
}

/**
 * Bring one icon in line with the library's look, for the fields given. Returns the icon and
 * notes on what's worth a look: changes that may not come out as meant.
 */
export function restyleIcon(icon: Icon, style: LibraryStyle, fields: LookField[]): { icon: Icon; notes: string[] } {
  const notes = new Set<string>()
  let i = icon
  if (fields.includes('strokes')) {
    i = withStyleSizes(i, style)
    const variants = { ...i.variants }
    for (const s of styleSizes(style)) variants[s] = { ...variants[s], strokeWidth: styleStroke(style, s) }
    i = { ...i, variants }
  }
  const corner = fields.includes('corner') && style.corner !== undefined
  const paint = fields.includes('paint') ? style.paint : undefined
  const padding = fields.includes('padding') && style.padding !== undefined
  if (!corner && !paint && !padding) return { icon: i, notes: [] }

  const variants = { ...i.variants }
  for (const size of sizesOf(i)) {
    const v = variants[size]
    if (!v.shapes) continue // follows the main drawing, which is restyled itself
    let shapes = v.shapes
    if (paint === 'filled') {
      // Outlines become one solid silhouette with the lines inside cut out as gaps, so the
      // detail stays as negative space instead of filling in to a blob.
      const before = shapes
      const made = toFilled(shapes, size, v.strokeWidth)
      if (made.changed) {
        shapes = made.shapes
        notes.add('Turned the outlines into a filled shape with the inner lines cut out. Worth a look.')
        if (before.some((s) => s.gen || s.bool)) notes.add('Its shapes were merged into one filled path.')
        if (blobCheck(before, shapes, size, v.strokeWidth)) notes.add('Came out as a solid with no cut-outs.')
        if (made.plain) notes.add('Filled in a shape that had nothing inside it; check it still reads (a lens may need to stay a ring).')
      }
    } else if (paint === 'outline') {
      shapes = shapes.map((s) => {
        if (!s.fill || !closed(s) || isDot(s, v.strokeWidth)) return s
        notes.add('Had filled shapes that are now outlines.')
        return { ...s, fill: false, stroke: true }
      })
    }
    // After paint (strokes change how far ink spreads), before corners (shrinking scales radii).
    if (padding) {
      const fit = fitPadding(shapes, size, atSize(style.padding!, size), v.strokeWidth)
      if (fit.k < 0.9) notes.add(`Shrunk ${Math.round((1 - fit.k) * 100)}% to keep the clear space at ${size} px.`)
      shapes = fit.shapes
    }
    if (corner) {
      const r = atSize(style.corner!, size)
      shapes = shapes.map((s) => {
        if (!s.bool) return withCorner(s, r)
        if (s.contours.some((c) => c.nodes.some((n) => n.r > 0))) notes.add('Has merged shapes whose corners were left as they are.')
        return s
      })
    }
    variants[size] = { ...v, shapes }
  }
  return { icon: { ...i, variants }, notes: [...notes] }
}

/** Every icon restyled, with how many changed and the ones worth checking by eye. */
export function restyleLibrary(lib: Library, style: LibraryStyle, fields: LookField[]) {
  const check: { id: string; name: string; notes: string[] }[] = []
  let changed = 0
  const icons = lib.icons.map((icon) => {
    const r = restyleIcon(icon, style, fields)
    if (JSON.stringify(r.icon) !== JSON.stringify(icon)) changed++
    if (r.notes.length) check.push({ id: icon.id, name: icon.name, notes: r.notes })
    return r.icon
  })
  return { icons, changed, check }
}

const median = (xs: number[]) => {
  if (!xs.length) return undefined
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
const quarter = (n: number) => Math.round(n * 4) / 4
const half = (n: number) => Math.round(n * 2) / 2

/** How one drawing looks: its corner radius, paint and clear space, at 24 px. */
function measure(shapes: Shape[], size: number, stroke: number) {
  const radii = shapes.flatMap((s) => s.contours.flatMap((c) => c.nodes.filter((n) => n.r > 0).map((n) => to24(n.r, size))))
  const areas = shapes.filter((s) => closed(s) && !isDot(s, stroke))
  const filled = areas.filter((s) => s.fill).length
  const b = boundsOf(shapes)
  const spread = Math.max(0, ...shapes.map((s) => inkSpread(s, stroke)))
  const gap = b ? Math.min(b.x, b.y, size - b.x - b.w, size - b.y - b.h) - spread : undefined
  return { radius: median(radii), filled, areas: areas.length, gap: gap === undefined ? undefined : to24(Math.max(0, gap), size) }
}

/**
 * The look an icon was drawn in, as a library style: its stroke carried to each library size,
 * its corner radius, whether it's outlines or filled and the space at its edge. Only what the
 * drawing shows is returned, with the fields that were found.
 */
export function lookOfIcon(icon: Icon, style?: LibraryStyle): { style: LibraryStyle; fields: LookField[] } {
  const size = icon.source
  const v = icon.variants[size]
  const m = measure(shapesFor(icon, size), size, v.strokeWidth)
  const out: LibraryStyle = { strokes: Object.fromEntries(styleSizes(style).map((s) => [s, Math.max(0.25, quarter((v.strokeWidth * s) / size))])) }
  const fields: LookField[] = ['strokes']
  if (m.radius !== undefined) {
    out.corner = quarter(m.radius)
    fields.push('corner')
  }
  if (m.areas) {
    out.paint = m.filled === m.areas ? 'filled' : m.filled === 0 ? 'outline' : undefined
    if (out.paint) fields.push('paint')
  }
  if (m.gap !== undefined) {
    out.padding = half(m.gap)
    fields.push('padding')
  }
  return { style: out, fields }
}

/** Where the library stands now: the typical corner radius and clear space across its icons. */
export function lookOfLibrary(lib: Library): { corner?: number; padding?: number; filled: number; outline: number } {
  const radii: number[] = []
  const gaps: number[] = []
  let filled = 0
  let outline = 0
  for (const icon of lib.icons) {
    const size = icon.source
    const shapes = shapesFor(icon, size)
    if (!shapes.length) continue
    const m = measure(shapes, size, icon.variants[size].strokeWidth)
    if (m.radius !== undefined) radii.push(m.radius)
    if (m.gap !== undefined) gaps.push(m.gap)
    if (m.areas && m.filled === m.areas) filled++
    else if (m.areas && m.filled === 0) outline++
  }
  const c = median(radii)
  const p = median(gaps)
  return { corner: c === undefined ? undefined : quarter(c), padding: p === undefined ? undefined : half(p), filled, outline }
}

/** A line for Claude about the look to draw in, at this size. Empty when nothing is set. */
/** The person's notes on the library, as a line for Claude. */
export function notesHint(style: LibraryStyle | undefined): string {
  const about = style?.about?.trim()
  const notes = style?.notes?.trim()
  return [about && `About this library: ${about}`, notes && `Style notes from the person: ${notes}`]
    .filter(Boolean)
    .map((t) => (/[.!?]$/.test(t as string) ? t : `${t}.`))
    .join(' ')
}

/** The library's look as words for Claude, notes included unless asked not to. */
export function lookHint(style: LibraryStyle | undefined, size: number, withNotes = true): string {
  if (!style) return ''
  const out: string[] = []
  if (style.corner !== undefined) out.push(style.corner > 0 ? `Round corners to about ${atSize(style.corner, size)} px.` : 'Keep corners sharp.')
  if (style.ends === 'square') out.push('Open line ends are square.')
  if (style.ends === 'butt') out.push('Open line ends are cut flat.')
  if (style.joins === 'miter') out.push('Corners of lines are sharp (mitred).')
  if (style.joins === 'bevel') out.push('Corners of lines are bevelled.')
  if (style.paint === 'outline') out.push('Draw in outlines; fill only small dots.')
  if (style.paint === 'filled') out.push('Draw filled: a solid silhouette with the inner detail cut out of it as gaps, not a filled blob.')
  if (style.padding !== undefined) out.push(`Leave ${atSize(style.padding, size)} px clear at each edge.`)
  if (style.detail === 'low') out.push('Keep it simple: as few shapes as read clearly.')
  if (style.detail === 'high') out.push('More detail is fine where it helps.')
  if (withNotes && notesHint(style)) out.push(notesHint(style))
  return out.join(' ')
}
