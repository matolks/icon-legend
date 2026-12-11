import { combine } from './boolean'
import { makeRect, shapeD } from './geometry'
import { newIcon, withShapes, type Icon, type Shape } from './model'

/**
 * The Icon Legend mark: a tile with a 2×2 grid of cells, three cut out and one left solid,
 * like a legend's key with one entry picked. Drawn with the app's own shapes and a cut-out,
 * on whole pixels at 16 and half pixels at 24 so it stays crisp in a browser tab.
 */
const PLAN = {
  16: { frame: [1, 1, 14, 14, 3.5], cell: 4, at: [3, 9], r: 1 },
  24: { frame: [1.5, 1.5, 21, 21, 5], cell: 6, at: [4.5, 13.5], r: 1.5 },
} as const

export function markShapes(size: 16 | 24 = 16): Shape[] {
  const p = PLAN[size]
  const [x, y, w, h, r] = p.frame
  const frame = { ...makeRect({ x, y, w, h }, r), fill: true, stroke: false }
  const [a, b] = p.at
  const cells = [
    [b, a],
    [a, b],
    [b, b],
  ].map(([cx, cy]) => makeRect({ x: cx, y: cy, w: p.cell, h: p.cell }, p.r))
  const cut = combine([frame, ...cells], 'subtract')
  if (!cut) throw new Error('The mark did not cut')
  return [{ ...cut, id: `mark-${size}` }]
}

/** The mark as an icon, so it can be opened and edited in the app like any other. */
export function markIcon(): Icon {
  const base = { ...newIcon('Icon Legend mark'), id: 'icon-legend-mark', tags: ['brand'] }
  return withShapes(withShapes(base, 16, markShapes(16)), 24, markShapes(24))
}

/**
 * The favicon: the exported 16 px SVG with a real colour instead of `currentColor`, which a
 * browser tab has nothing to resolve against. Ink on light tab bars, near-white on dark ones.
 */
export function faviconSvg(): string {
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 16 16">',
    '  <style>path{fill:#14181b}@media (prefers-color-scheme:dark){path{fill:#f4f7f5}}</style>',
    `  <path d="${markD(16)}" fill-rule="evenodd"/>`,
    '</svg>',
    '',
  ].join('\n')
}

/** The mark's outline as one path, for the header and the favicon. */
export const markD = (size: 16 | 24 = 16) => shapeD(markShapes(size)[0])
