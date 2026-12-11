import { boundsOf, inkSpread } from './geometry'
import { classify, keylineSize } from './guideRules'
import { atSize, type LookField } from './look'
import { newIcon, shapesFor, styleSizes, styleStroke, withShapes, type Icon, type Library, type Shape } from './model'
import { rasterize } from './render'
import { referencesOf } from './siblings'

/**
 * How well each icon fits its library's style: stroke, clear space, corners, outline or
 * filled, keyline size and visual weight. Weight is ink coverage compared with the library's
 * typical icon, so it needs a few drawn icons before it says anything.
 */

export type FitKind = 'stroke' | 'padding' | 'corner' | 'paint' | 'keyline' | 'weight' | 'detail'
/**
 * `fix` names the style field that brings it in line automatically, where one does. `score` is
 * how far off it is: 1 is just past the line, 2 twice as far, so the worst can be shown first.
 */
export type FitIssue = { kind: FitKind; message: string; fix?: LookField; score: number }

const MIN_FOR_WEIGHT = 5
const HEAVY = 1.35
const LIGHT = 0.7

const weights = new WeakMap<Icon, number>()

/** Share of the canvas the icon inks, 0 to 1, at 24 px where it has that size. */
export function inkWeight(icon: Icon): number {
  const known = weights.get(icon)
  if (known !== undefined) return known
  const size = icon.variants[24] ? 24 : icon.source
  const shapes = shapesFor(icon, size).filter((s) => !s.hidden)
  let w = 0
  if (shapes.length) {
    const r = rasterize(shapes, size, icon.variants[size].strokeWidth, 1, 3)
    let sum = 0
    for (const v of r.ink) sum += v
    w = sum / (255 * r.ink.length)
  }
  weights.set(icon, w)
  return w
}

const drawn = (i: Icon) => shapesFor(i, i.source).length > 0
/** How many separate pieces an icon is drawn with, at its main size. */
const partsOf = (i: Icon) => shapesFor(i, i.source).filter((s) => !s.hidden).reduce((n, s) => n + Math.max(1, s.contours.length), 0)

const median = (ws: number[]) => {
  const s = [...ws].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/**
 * The weight icons are held to: the reference icons' when two or more are drawn, since those
 * are the ones you approved, else the library's typical icon once there are a few.
 */
export type Typical = { weight: number; from: 'references' | 'library'; parts?: number }
export function typicalOf(lib: Library): Typical | undefined {
  const refs = referencesOf(lib).filter(drawn)
  const all = lib.icons.filter(drawn)
  const parts = all.length < MIN_FOR_WEIGHT ? undefined : median(all.map(partsOf))
  if (refs.length >= 2) return { weight: median(refs.map(inkWeight)), from: 'references', parts }
  return all.length < MIN_FOR_WEIGHT ? undefined : { weight: median(all.map(inkWeight)), from: 'library', parts }
}

/** The typical weight across the library, or undefined with too few icons to say. */
export function typicalWeight(lib: Library): number | undefined {
  return typicalOf(lib)?.weight
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** What doesn't fit the library's style in one icon. Empty when it fits or has nothing drawn. */
export function styleFit(icon: Icon, lib: Library, typical = typicalOf(lib)): FitIssue[] {
  if (!drawn(icon)) return []
  const style = lib.style
  const out: FitIssue[] = []

  const offSizes = styleSizes(style).filter((s) => icon.variants[s] && Math.abs(icon.variants[s].strokeWidth - styleStroke(style, s)) > 0.01)
  const strokes = offSizes.map((s) => `${s} px has ${icon.variants[s].strokeWidth}, the library uses ${styleStroke(style, s)}`)
  if (strokes.length) {
    const worst = Math.max(...offSizes.map((s) => Math.abs(icon.variants[s].strokeWidth - styleStroke(style, s)) / styleStroke(style, s)))
    out.push({ kind: 'stroke', message: `Stroke: ${strokes.join('; ')}.`, fix: 'strokes', score: 1 + worst * 2 })
  }

  const size = icon.source
  const stroke = icon.variants[size].strokeWidth
  const shapes = shapesFor(icon, size)
  const b = boundsOf(shapes)

  if (style?.padding !== undefined && b) {
    const pad = atSize(style.padding, size)
    const spread = Math.max(0, ...shapes.map((s) => inkSpread(s, stroke)))
    const gap = Math.min(b.x, b.y, size - b.x - b.w, size - b.y - b.h) - spread
    if (gap < pad - 0.25)
      out.push({ kind: 'padding', message: `Runs into the clear space: ${r1(Math.max(0, gap))} px from the edge, the library keeps ${pad}.`, fix: 'padding', score: 1 + (pad - Math.max(0, gap)) / Math.max(pad, 1) })
  }

  if (style?.corner !== undefined) {
    const want = atSize(style.corner, size)
    const off = shapes.some((s) => !s.bool && s.contours.some((c) => c.nodes.some((n) => n.r > 0 && Math.abs(n.r - want) > 0.26)))
    if (off) out.push({ kind: 'corner', message: `Rounded corners differ from the library's ${want} px.`, fix: 'corner', score: 1 })
  }

  if (style?.paint) {
    const areas = shapes.filter((s) => s.contours.length && s.contours.every((c) => c.closed))
    const big = areas.filter((s) => {
      const sb = boundsOf([s])
      return !!sb && Math.max(sb.w, sb.h) > stroke * 3
    })
    const wrong = style.paint === 'outline' ? big.some((s) => s.fill) : areas.some((s) => !s.fill)
    if (wrong) out.push({ kind: 'paint', message: style.paint === 'outline' ? 'Has filled shapes in an outline library.' : 'Has outlines in a filled library.', fix: 'paint', score: 1.5 })
  }

  // The keyline: judged on the biggest shape, when it's a keyline kind and fills much of the canvas.
  const main = [...shapes]
    .map((s) => ({ s, b: boundsOf([s]) }))
    .filter((x) => x.b)
    .sort((x, y) => y.b!.w * y.b!.h - x.b!.w * x.b!.h)[0]
  const kind = main ? classify(main.s) : null
  if (kind && ['square', 'circle', 'tall', 'wide'].includes(kind.k.id) && Math.max(kind.w, kind.h) >= size * 0.5) {
    const [kw, kh] = keylineSize(kind.k, size)
    const tol = size / 24
    const miss = Math.max(Math.abs(kind.w - kw), Math.abs(kind.h - kh))
    if (miss > tol) out.push({ kind: 'keyline', message: `Its ${kind.k.label.toLowerCase()} is ${r1(kind.w)} × ${r1(kind.h)}; the keyline is ${kw} × ${kh} at ${size} px.`, score: miss / tol })
  }

  if (typical && typical.weight > 0) {
    const w = inkWeight(icon)
    const ratio = w / typical.weight
    const than = typical.from === 'references' ? 'your reference icons have' : "the library's typical icon has"
    if (ratio > HEAVY || ratio < LIGHT)
      out.push({
        kind: 'weight',
        message: `${ratio > 1 ? 'Heavier' : 'Lighter'} than ${typical.from === 'references' ? 'your references' : 'most'}: ${Math.round(w * 100)}% ink, ${than} ${Math.round(typical.weight * 100)}%.`,
        score: ratio > 1 ? ratio / HEAVY : LIGHT / ratio,
      })
  }
  // Busy icons: many more pieces than the library's usual turn to mush at small sizes.
  if (typical?.parts) {
    const n = partsOf(icon)
    const limit = Math.max(6, typical.parts * (style?.detail === 'low' ? 1.5 : style?.detail === 'high' ? 3 : 2))
    if (n > limit)
      out.push({ kind: 'detail', message: `Busier than most: ${n} parts, most here have ${Math.round(typical.parts)}. Fewer, bigger parts read better at small sizes.`, score: n / limit })
  }
  return out
}

/** How far off an icon is overall: its issues' scores added up. */
export const fitScore = (issues: FitIssue[]) => issues.reduce((n, i) => n + i.score, 0)

/** The issues an icon was marked fine with, as one key, so a new kind of issue brings it back. */
export const issueKey = (issues: FitIssue[]) => [...new Set(issues.map((i) => i.kind))].sort().join(',')

/** Whether the person marked this icon fine as is, and nothing new has come up since. */
export function markedFine(lib: Library, id: string, issues: FitIssue[]): boolean {
  const key = lib.style?.fine?.[id]
  if (key === undefined) return false
  const was = new Set(key.split(',').filter(Boolean))
  return issues.every((i) => was.has(i.kind))
}

/** Every icon that doesn't fit, the furthest off first. Icons marked fine as is are left out unless asked for. */
export function outliers(lib: Library, withFine = false): { icon: Icon; issues: FitIssue[]; score: number; fine: boolean }[] {
  const typical = typicalOf(lib)
  return lib.icons
    .map((icon) => {
      const issues = styleFit(icon, lib, typical)
      return { icon, issues, score: fitScore(issues), fine: markedFine(lib, icon.id, issues) }
    })
    .filter((x) => x.issues.length && (withFine || !x.fine))
    .sort((a, b) => b.score - a.score)
}

/** The style fields that would fix these issues automatically. */
export const fixesFor = (issues: FitIssue[]): LookField[] => [...new Set(issues.flatMap((i) => (i.fix ? [i.fix] : [])))]

/**
 * Style fit for a drawing that isn't in the library yet, judged as if it were added at this
 * size. Stroke is left out: a new drawing always takes the library's stroke.
 */
export function draftFit(shapes: Shape[], size: number, lib: Library, typical = typicalOf(lib)): FitIssue[] {
  const fresh = newIcon('Draft', lib.style)
  const sized = fresh.variants[size] ? fresh : { ...fresh, variants: { ...fresh.variants, [size]: { strokeWidth: styleStroke(lib.style, size), shapes: null } } }
  return styleFit(withShapes(sized, size, shapes), lib, typical).filter((i) => i.kind !== 'stroke')
}

/** What to tell the model when its drawing came out off-style, so the next try fixes it. */
export function redrawHint(issues: FitIssue[]): string {
  if (!issues.length) return ''
  return `Your last try didn't match the library: ${issues.map((i) => i.message).join(' ')} Draw it again and fix that.`
}
