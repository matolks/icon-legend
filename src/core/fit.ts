import { boundsOf, inkSpread } from './geometry'
import { classify, keylineSize } from './guideRules'
import { atSize, type LookField } from './look'
import { shapesFor, styleSizes, styleStroke, type Icon, type Library } from './model'
import { rasterize } from './render'

/**
 * How well each icon fits its library's style: stroke, clear space, corners, outline or
 * filled, keyline size and visual weight. Weight is ink coverage compared with the library's
 * typical icon, so it needs a few drawn icons before it says anything.
 */

export type FitKind = 'stroke' | 'padding' | 'corner' | 'paint' | 'keyline' | 'weight'
/** `fix` names the style field that brings it in line automatically, where one does. */
export type FitIssue = { kind: FitKind; message: string; fix?: LookField }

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

/** The typical weight across the library, or undefined with too few icons to say. */
export function typicalWeight(lib: Library): number | undefined {
  const ws = lib.icons.filter(drawn).map(inkWeight).sort((a, b) => a - b)
  if (ws.length < MIN_FOR_WEIGHT) return undefined
  const m = ws.length >> 1
  return ws.length % 2 ? ws[m] : (ws[m - 1] + ws[m]) / 2
}

const r1 = (n: number) => Math.round(n * 10) / 10

/** What doesn't fit the library's style in one icon. Empty when it fits or has nothing drawn. */
export function styleFit(icon: Icon, lib: Library, typical = typicalWeight(lib)): FitIssue[] {
  if (!drawn(icon)) return []
  const style = lib.style
  const out: FitIssue[] = []

  const strokes = styleSizes(style)
    .filter((s) => icon.variants[s] && Math.abs(icon.variants[s].strokeWidth - styleStroke(style, s)) > 0.01)
    .map((s) => `${s} px has ${icon.variants[s].strokeWidth}, the library uses ${styleStroke(style, s)}`)
  if (strokes.length) out.push({ kind: 'stroke', message: `Stroke: ${strokes.join('; ')}.`, fix: 'strokes' })

  const size = icon.source
  const stroke = icon.variants[size].strokeWidth
  const shapes = shapesFor(icon, size)
  const b = boundsOf(shapes)

  if (style?.padding !== undefined && b) {
    const pad = atSize(style.padding, size)
    const spread = Math.max(0, ...shapes.map((s) => inkSpread(s, stroke)))
    const gap = Math.min(b.x, b.y, size - b.x - b.w, size - b.y - b.h) - spread
    if (gap < pad - 0.25) out.push({ kind: 'padding', message: `Runs into the clear space: ${r1(Math.max(0, gap))} px from the edge, the library keeps ${pad}.`, fix: 'padding' })
  }

  if (style?.corner !== undefined) {
    const want = atSize(style.corner, size)
    const off = shapes.some((s) => !s.bool && s.contours.some((c) => c.nodes.some((n) => n.r > 0 && Math.abs(n.r - want) > 0.26)))
    if (off) out.push({ kind: 'corner', message: `Rounded corners differ from the library's ${want} px.`, fix: 'corner' })
  }

  if (style?.paint) {
    const areas = shapes.filter((s) => s.contours.length && s.contours.every((c) => c.closed))
    const big = areas.filter((s) => {
      const sb = boundsOf([s])
      return !!sb && Math.max(sb.w, sb.h) > stroke * 3
    })
    const wrong = style.paint === 'outline' ? big.some((s) => s.fill) : areas.some((s) => !s.fill)
    if (wrong) out.push({ kind: 'paint', message: style.paint === 'outline' ? 'Has filled shapes in an outline library.' : 'Has outlines in a filled library.', fix: 'paint' })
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
    if (Math.abs(kind.w - kw) > tol || Math.abs(kind.h - kh) > tol)
      out.push({ kind: 'keyline', message: `Its ${kind.k.label.toLowerCase()} is ${r1(kind.w)} × ${r1(kind.h)}; the keyline is ${kw} × ${kh} at ${size} px.` })
  }

  if (typical) {
    const w = inkWeight(icon)
    const ratio = w / typical
    if (ratio > HEAVY || ratio < LIGHT)
      out.push({ kind: 'weight', message: `${ratio > 1 ? 'Heavier' : 'Lighter'} than most: ${Math.round(w * 100)}% ink, the library's typical icon has ${Math.round(typical * 100)}%.` })
  }
  return out
}

/** Every icon that doesn't fit, most issues first. */
export function outliers(lib: Library): { icon: Icon; issues: FitIssue[] }[] {
  const typical = typicalWeight(lib)
  return lib.icons
    .map((icon) => ({ icon, issues: styleFit(icon, lib, typical) }))
    .filter((x) => x.issues.length)
    .sort((a, b) => b.issues.length - a.issues.length)
}

/** The style fields that would fix these issues automatically. */
export const fixesFor = (issues: FitIssue[]): LookField[] => [...new Set(issues.flatMap((i) => (i.fix ? [i.fix] : [])))]
