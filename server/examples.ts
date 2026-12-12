import type { Shape } from '../src/core/model'
import { describeShapes } from '../src/core/ops'
import { svgToShapes } from '../src/core/svgImport'
import type { IconPaint } from '../src/core/paint'
import challenge from '../src/core/fixtures/challenge-24.svg?raw'
import lunch from '../src/core/fixtures/lunch-16.svg?raw'

/**
 * Two of the person's own filled icons, shown to the model as the bar for detail: a figure pushing
 * a boulder with a gap around the arm, and a lunch box of three stacked layers with thin gaps and
 * a wavy middle. They set how much detail a small icon carries, not what it looks like.
 */
export type Example = { name: string; size: number; shapes: Shape[]; why: string }

export const EXAMPLES: Example[] = [
  { name: 'challenge', size: 24, shapes: svgToShapes(challenge, 24), why: 'a figure pushing a boulder: the arm, legs and boulder are separate solids with a gap of about 1 px wherever they would touch' },
  { name: 'lunch', size: 16, shapes: svgToShapes(lunch, 16), why: 'three stacked layers at 16 px: thin gaps between them, a wavy middle edge, the detail cut out of solids rather than drawn on top' },
]

export function examplesText(paint?: IconPaint): string {
  const lines = [
    paint === 'filled'
      ? "Two of the person's own icons, the standard for detail. Match how much they carry and how they get it (separate solids, cut-outs, wavy and stepped edges), not what they show:"
      : "Two of the person's own icons, the standard for detail. They're filled and this icon may not be: take only how much detail they carry at their size, not the fill or the subject:",
  ]
  for (const e of EXAMPLES) lines.push(`${e.name} (${e.size} px), ${e.why}: ${JSON.stringify(describeShapes(e.shapes).map(({ fill, stroke, d }) => ({ fill, stroke, d })))}`)
  return lines.join('\n')
}
