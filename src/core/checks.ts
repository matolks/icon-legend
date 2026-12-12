import { craftChecks } from './craft'
import { boundsOf, offGridEdges } from './geometry'
import { edgePadding } from './guideRules'
import { shapesFor, type Icon, type Shape } from './model'

export type Finding = { level: 'error' | 'warn'; message: string; ids?: string[] }

/**
 * Quick checks an icon should pass before anyone looks at it: the same things a designer
 * would catch by eye. Used to judge agent drafts and to flag hand edits in the MCP.
 */
export function checkShapes(shapes: Shape[], size: number, strokeWidth: number): Finding[] {
  const out: Finding[] = []
  const visible = shapes.filter((s) => !s.hidden)
  if (!visible.length) return [{ level: 'error', message: 'The icon is empty.' }]

  const pad = edgePadding(size)
  const ink = (s: Shape) => {
    const b = boundsOf([s])!
    const h = s.stroke ? strokeWidth / 2 : 0
    return { x: b.x - h, y: b.y - h, w: b.w + 2 * h, h: b.h + 2 * h }
  }
  const outside = visible.filter((s) => {
    const b = ink(s)
    return b.x < -0.01 || b.y < -0.01 || b.x + b.w > size + 0.01 || b.y + b.h > size + 0.01
  })
  if (outside.length) out.push({ level: 'error', message: 'Some ink is off the canvas.', ids: outside.map((s) => s.id) })

  const inPad = visible.filter((s) => !outside.includes(s)).filter((s) => {
    const b = ink(s)
    return b.x < pad - 0.01 || b.y < pad - 0.01 || b.x + b.w > size - pad + 0.01 || b.y + b.h > size - pad + 0.01
  })
  if (inPad.length) out.push({ level: 'warn', message: `Ink reaches into the ${pad} px edge padding.`, ids: inPad.map((s) => s.id) })

  // Crisp edges: the ink's straight sides should sit on the half-pixel grid.
  const blurry = visible.filter((s) => offGridEdges(s, strokeWidth).length > 0)
  if (blurry.length) out.push({ level: 'warn', message: 'Some edges fall between half pixels and will look soft. The grid op fixes it.', ids: blurry.map((s) => s.id) })

  const tiny = visible.filter((s) => {
    const b = boundsOf([s])!
    return Math.max(b.w, b.h) < strokeWidth * 1.5 && s.fill
  })
  if (tiny.length) out.push({ level: 'warn', message: 'Some shapes are smaller than a stroke and may vanish.', ids: tiny.map((s) => s.id) })

  const invisible = visible.filter((s) => !s.fill && !s.stroke)
  if (invisible.length) out.push({ level: 'error', message: 'Some shapes have neither fill nor stroke.', ids: invisible.map((s) => s.id) })

  // The craft a designer applies by eye: keylines, overshoot, smooth curves, balance.
  out.push(...craftChecks(visible, size, strokeWidth))
  return out
}

export const checkIcon = (icon: Icon, size: number) => checkShapes(shapesFor(icon, size), size, icon.variants[size].strokeWidth)
