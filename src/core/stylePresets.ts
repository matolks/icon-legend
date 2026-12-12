import { combine, outlineStroke } from './boolean'
import { cutWidth } from './filled'
import { restyleIcon, type LookField } from './look'
import { styleSizes, styleStroke, uid, type Icon, type LibraryStyle, type Shape } from './model'
import { svgToShapes } from './svgImport'

/** The look a library starts with: stroke and corners at 24 px, line ends, paint and detail. */
export type Look = { stroke: number; corner: number; ends?: LibraryStyle['ends']; joins?: LibraryStyle['joins']; paint?: LibraryStyle['paint']; detail?: LibraryStyle['detail'] }

export type StylePreset = { id: string; name: string; blurb: string; look: Look }

export const STYLE_PRESETS: StylePreset[] = [
  { id: 'clean', name: 'Clean outline', blurb: 'Even 1.5 px lines, small rounded corners', look: { stroke: 1.5, corner: 1.5, paint: 'outline' } },
  { id: 'soft', name: 'Soft and rounded', blurb: 'Thicker lines, big friendly corners', look: { stroke: 2, corner: 3.5, paint: 'outline', detail: 'low' } },
  { id: 'bold', name: 'Bold filled', blurb: 'Solid shapes that read at small sizes', look: { stroke: 2, corner: 2, paint: 'filled', detail: 'low' } },
  { id: 'sharp', name: 'Sharp and thin', blurb: 'Fine lines, square ends, crisp corners', look: { stroke: 1, corner: 0, ends: 'square', joins: 'miter', paint: 'outline', detail: 'high' } },
]

export const DEFAULT_LOOK: Look = STYLE_PRESETS[0].look

/** The preset a look matches exactly, if any. */
export const presetOf = (look: Look) => STYLE_PRESETS.find((p) => JSON.stringify(p.look) === JSON.stringify(look))

const quarter = (n: number) => Math.max(0.25, Math.round(n * 4) / 4)

/** A look as library style fields: the stroke scaled to each size, the rest as is. */
export function lookToStyle(look: Look, base?: LibraryStyle): LibraryStyle {
  const strokes: Record<string, number> = {}
  for (const s of styleSizes(base)) strokes[s] = quarter((look.stroke * s) / 24)
  return { strokes, corner: look.corner, ends: look.ends, joins: look.joins, paint: look.paint, detail: look.detail }
}

/** The style fields a look sets, for mergeLook and the Style panel. */
export const LOOK_SET: LookField[] = ['strokes', 'corner', 'ends', 'joins', 'paint', 'detail']

/** The look a library has now, read from its style, for the Build and Style panels to start from. */
export function lookOf(style?: LibraryStyle): Look {
  return { stroke: styleStroke(style, 24), corner: style?.corner ?? DEFAULT_LOOK.corner, ends: style?.ends, joins: style?.joins, paint: style?.paint, detail: style?.detail }
}

/** Four everyday icons drawn plainly at 24 px, to show a look before anything is drawn. */
const SAMPLE_SVGS: [string, string][] = [
  ['Home', '<polyline points="3,11 12,3 21,11"/><rect x="5" y="9.5" width="14" height="11.5" rx="1.5"/><rect x="10" y="14.5" width="4" height="6.5" rx="1"/>'],
  ['Search', '<circle cx="10.5" cy="10.5" r="6.5"/><line x1="15.5" y1="15.5" x2="20.5" y2="20.5"/>'],
  ['Calendar', '<rect x="3" y="5" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="3" x2="8" y2="7"/><line x1="16" y1="3" x2="16" y2="7"/>'],
  ['Chat', '<rect x="3" y="4" width="18" height="13" rx="2"/><polyline points="8,17 8,21 13,17"/>'],
]

export const SAMPLE_NAMES = SAMPLE_SVGS.map(([n]) => n)

/** A 24 px icon from shapes, with the look's stroke. */
export function sampleIcon(name: string, shapes: Icon['variants'][number]['shapes'], look: Look): Icon {
  return { id: uid(), name, source: 24, variants: { 24: { strokeWidth: look.stroke, shapes } } }
}

/** An icon redrawn in a look: its stroke, corners and paint. Used for the built-in samples and Claude's. */
export function inLook(icon: Icon, look: Look): Icon {
  const style = lookToStyle(look, { sizes: [24] })
  const v = icon.variants[24] ?? icon.variants[icon.source]
  const at24: Icon = { ...icon, source: 24, variants: { 24: { strokeWidth: look.stroke, shapes: v.shapes } } }
  return restyleIcon(at24, style, ['corner', 'paint']).icon
}

const solids = (body: string) => svgToShapes(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" stroke="none">${body}</svg>`, 24)
const r2 = (n: number) => Math.round(n * 100) / 100

/** Solids united, then the cuts taken out: one filled shape. */
function carve(keep: Shape[], cuts: Shape[]): Shape[] {
  const body = keep.length > 1 ? combine(keep, 'unite') : keep[0]
  const out = body && cuts.length ? combine([body, ...cuts], 'subtract') : body
  return out ? [{ ...out, fill: true, stroke: false }] : []
}

/**
 * The same four icons drawn filled the way a designer would: a solid silhouette with the
 * detail cut out of it (the door, the lens, the date grid, the dots in the bubble), not the
 * outlines filled in. Corners and cut widths follow the look.
 */
function filledSamples(look: Look): [string, Shape[]][] {
  const g = cutWidth(24, look.stroke)
  const rc = Math.min(look.corner, 3)
  const ring = Math.max(2.5, look.stroke + 1)
  const lens = 7.25
  const handle = outlineStroke({ id: 'h', fill: false, stroke: true, contours: [{ closed: false, nodes: [{ x: 15.6, y: 15.6, r: 0 }, { x: 20.4, y: 20.4, r: 0 }] }] }, ring + 0.5)
  return [
    ['Home', carve(solids(`<polygon points="12,2.5 22.5,11.5 1.5,11.5"/><rect x="4" y="10" width="16" height="11.5" rx="${rc}"/>`), solids(`<rect x="${r2(12 - g - 0.75)}" y="14.5" width="${r2(2 * g + 1.5)}" height="9" rx="${Math.min(rc, 1)}"/>`))],
    ['Search', carve([...solids(`<circle cx="10.5" cy="10.5" r="${lens}"/>`), ...(handle ? [handle] : [])], solids(`<circle cx="10.5" cy="10.5" r="${r2(lens - ring)}"/>`))],
    [
      'Calendar',
      carve(
        solids(`<rect x="3" y="4.5" width="18" height="17" rx="${rc}"/><rect x="6.75" y="2" width="2.5" height="5" rx="1.25"/><rect x="14.75" y="2" width="2.5" height="5" rx="1.25"/>`),
        solids(
          `<rect x="2" y="${r2(9.5 - g / 2)}" width="20" height="${g}"/>` +
            [7, 11, 15].flatMap((x) => [13, 17].map((y) => `<rect x="${x}" y="${y}" width="2" height="2" rx="0.5"/>`)).join(''),
        ),
      ),
    ],
    ['Chat', carve(solids(`<rect x="3" y="4" width="18" height="13" rx="${rc}"/><polygon points="7,16 7,21.5 13,16"/>`), solids([8, 12, 16].map((x) => `<circle cx="${x}" cy="10.5" r="${r2(Math.min(1.5, Math.max(1.25, g / 2 + 0.25)))}"/>`).join('')))],
  ]
}

/** The built-in samples in a look. Filled looks get properly filled drawings, not filled outlines. */
export function samplesIn(look: Look): Icon[] {
  if (look.paint === 'filled') return filledSamples(look).map(([name, shapes]) => inLook(sampleIcon(name, shapes, look), look))
  return SAMPLE_SVGS.map(([name, body]) =>
    inLook(sampleIcon(name, svgToShapes(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${body}</svg>`, 24), look), look),
  )
}
