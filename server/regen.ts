import type { Shape } from '../src/core/model'
import { describeShapes } from '../src/core/ops'
import { draw, type Draft } from './agent'
import { addUsage, NO_USAGE, type Model, type Usage } from './claude'

/**
 * New drawings of an icon from scratch: several versions side by side, each told to take a
 * different line, all in the style of a few icons from the same library. Used to redraw one
 * icon, and (in batches) to fill a library from a list of names.
 */

export type StyleIcon = { name: string; shapes: Shape[] }
export type MakeJob = {
  name: string
  size: number
  strokeWidth: number
  /** What the person wants beyond the name. */
  ask?: string
  /** The drawing being replaced, if any: a starting idea, not something to keep. */
  current?: Shape[]
  /** A few finished icons from the same library, to match. */
  siblings?: StyleIcon[]
  count?: number
  /** current is the person's rough sketch: follow its idea and layout, and clean it up. */
  sketch?: boolean
}
export type Made = { versions: Draft[]; failed: string[]; usage: Usage }

const LINES = [
  'Take the most familiar, expected way to show it, drawn cleanly.',
  'Try a different idea or composition from the obvious one: another metaphor, angle or crop.',
  'Make it as simple as it can be while still reading clearly at 16 px.',
  'Lean on bolder, filled forms where the style allows.',
]

const SKETCH_LINES = [
  'Stay as close to the sketch as you can: the same parts in the same places, only cleaned up.',
  'Keep the idea and layout, but simplify: fewer parts and cleaner geometry.',
  'Keep the idea, and adjust proportions and balance freely so it reads clearly at 16 px.',
]

/** The style reference: sibling icons as shape lists, trimmed so the prompt stays small. */
export function styleContext(siblings: StyleIcon[] = [], current?: Shape[], sketch = false): string {
  const parts: string[] = []
  const usable = siblings.filter((s) => s.shapes.length && s.shapes.length <= 30).slice(0, 3)
  if (usable.length) {
    parts.push('Icons already in this library, to match in stroke, corner rounding, fill and how much detail they carry:')
    for (const s of usable) parts.push(`${s.name}: ${JSON.stringify(describeShapes(s.shapes).map(({ kind, fill, stroke, d }) => ({ kind, fill, stroke, d })))}`)
  }
  if (current?.length && sketch)
    parts.push(`The person's rough sketch, drawn by hand. Follow its idea and composition, but rebuild it cleanly: use the recipe shapes (rect, ellipse, star, polygon…) where they fit instead of freehand paths, snap to whole or half pixels, and keep strokes and corners in the library's style: ${JSON.stringify(describeShapes(current).map(({ kind, d }) => ({ kind, d })))}`)
  else if (current?.length) parts.push(`The drawing being replaced (ideas only; don't copy it): ${JSON.stringify(describeShapes(current).map(({ d }) => d))}`)
  return parts.join('\n')
}

export async function makeVersions(job: MakeJob, model: Model, deflate: (b: Uint8Array) => Uint8Array): Promise<Made> {
  const count = Math.max(1, Math.min(4, job.count ?? 3))
  const sketch = !!job.sketch && !!job.current?.length
  const context = styleContext(job.siblings, job.current, sketch)
  const runs = await Promise.allSettled(
    Array.from({ length: count }, (_, n) =>
      draw(
        {
          shapes: [],
          size: job.size,
          strokeWidth: job.strokeWidth,
          ask: (sketch
            ? `Turn the rough sketch of "${job.name}" into a finished icon, on the empty canvas.${job.ask ? ` ${job.ask}` : ''} ${count > 1 ? `This is version ${n + 1} of ${count}. ${SKETCH_LINES[n % SKETCH_LINES.length]}` : ''}`
            : `Draw an icon of "${job.name}" on the empty canvas.${job.ask ? ` ${job.ask}` : ''} ${count > 1 ? `This is version ${n + 1} of ${count}. ${LINES[n]}` : ''}`
          ).trim(),
          context,
          effort: 'medium',
          rounds: 2,
        },
        model,
        deflate,
      ),
    ),
  )
  const versions: Draft[] = []
  const failed: string[] = []
  let usage = NO_USAGE
  for (const r of runs) {
    if (r.status === 'fulfilled') {
      versions.push(r.value)
      usage = addUsage(usage, r.value.usage)
    } else failed.push((r.reason as Error)?.message ?? 'failed')
  }
  // Every run failing is an error worth a status code; some failing is shown beside the rest.
  if (!versions.length) throw runs.map((r) => (r as PromiseRejectedResult).reason)[0]
  return { versions, failed, usage }
}
