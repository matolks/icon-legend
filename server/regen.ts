import type { Shape } from '../src/core/model'
import { describeShapes } from '../src/core/ops'
import { toFilled } from '../src/core/filled'
import { KEEP, type IconPaint, type RefineLevel } from '../src/core/paint'
import { draw, type Draft } from './agent'
import { examplesText } from './examples'
import { barFor, gate, type StyleBar, type Verdict } from './gate'
import { addUsage, ModelError, NO_USAGE, type Model, type Usage } from './claude'

/**
 * New drawings of an icon from scratch: several versions side by side, each told to take a
 * different line, all in the style of a few icons from the same library. Used to redraw one
 * icon, and (in batches) to fill a library from a list of names.
 */

export type StyleIcon = { name: string; shapes: Shape[]; strokeWidth?: number }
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
  /** Outline or filled. Filled icons are drawn as solid silhouettes. */
  paint?: IconPaint
  /** The library's fingerprint and bar; versions that don't beat them are held back. */
  style?: StyleBar
}
/**
 * `held`: versions the better-than gate held back, with `verdicts` saying why (one per version,
 * kept and held, in the order drawn). `bar` is the library's bar and `previousScore` the drawing's.
 */
export type Made = { versions: Draft[]; failed: string[]; usage: Usage; held?: Draft[]; verdicts?: Verdict[]; bar?: number; previousScore?: number; judged?: boolean }

/** Put the versions through the better-than gate. */
async function gated(made: Made, job: { name: string; size: number; strokeWidth: number; previous: Shape[]; siblings?: StyleIcon[]; paint?: IconPaint; style?: StyleBar }, model: Model, deflate: (b: Uint8Array) => Uint8Array): Promise<Made> {
  if (!made.versions.length) return made
  const g = await gate(made.versions, job, model, deflate)
  const scored = (d: Draft, i: number) => ({ ...d, score: g.verdicts[i].score })
  const all = made.versions.map(scored)
  const pass = (i: number) => g.verdicts[i].better && g.verdicts[i].fits
  return {
    ...made,
    versions: all.filter((_, i) => pass(i)),
    held: all.map((d, i) => ({ ...d, why: g.verdicts[i].why })).filter((_, i) => !pass(i)),
    verdicts: g.verdicts,
    bar: g.bar,
    ...(g.previous === undefined ? {} : { previousScore: g.previous }),
    judged: g.judged,
    usage: addUsage(made.usage, g.usage),
  }
}

const LINES = [
  'Take the most familiar, expected way to show it, drawn cleanly.',
  'Try a different idea or composition from the obvious one: another metaphor, angle or crop.',
  'Make it as simple as it can be while still reading clearly at 16 px.',
  'Lean on bolder forms where the style allows.',
]

const SKETCH_LINES = [
  'Stay as close to the sketch as you can: the same parts in the same places, only cleaned up.',
  'Keep the idea and layout, but simplify: fewer parts and cleaner geometry.',
  'Keep the idea, and adjust proportions and balance freely so it reads clearly at 16 px.',
]

/** The style reference: sibling icons as shape lists, trimmed so the prompt stays small. */
export function styleContext(siblings: StyleIcon[] = [], current?: Shape[], sketch = false, paint?: IconPaint): string {
  const parts: string[] = []
  // The library's own icons, the ones with the most to them first: those show its detail best.
  const usable = siblings
    .filter((s) => s.shapes.length && s.shapes.length <= 30)
    .map((s, i) => ({ s, i, weight: s.shapes.reduce((n, x) => n + x.contours.reduce((m, c) => m + c.nodes.length, 0), 0) }))
    .sort((a, b) => b.weight - a.weight || a.i - b.i)
    .slice(0, 4)
    .map(({ s }) => s)
  if (usable.length) {
    parts.push('Icons already in this library, to match in stroke, corner rounding, fill and how much detail they carry:')
    for (const s of usable) parts.push(`${s.name}: ${JSON.stringify(describeShapes(s.shapes).map(({ kind, fill, stroke, d }) => ({ kind, fill, stroke, d })))}`)
  }
  parts.push(examplesText(paint))
  if (current?.length && sketch)
    parts.push(
      `The current drawing. Follow its idea and composition, but rebuild it cleanly: use the recipe shapes (rect, ellipse, star, polygon…) where they fit instead of freehand paths, snap to whole or half pixels, and keep ${paint === 'filled' ? 'it filled: the outer edge as one solid silhouette and the lines inside it cut out as gaps, never a filled-in blob' : "strokes and corners in the library's style"}: ${JSON.stringify(describeShapes(current).map(({ kind, fill, stroke, d }) => ({ kind, fill, stroke, d })))}`,
    )
  else if (current?.length) parts.push(`The drawing being replaced (ideas only; don't copy it): ${JSON.stringify(describeShapes(current).map(({ fill, stroke, d }) => ({ fill, stroke, d })))}`)
  return parts.join('\n')
}

export async function makeVersions(job: MakeJob, model: Model, deflate: (b: Uint8Array) => Uint8Array): Promise<Made> {
  const count = Math.max(1, Math.min(4, job.count ?? 3))
  const sketch = !!job.sketch && !!job.current?.length
  const context = styleContext(job.siblings, job.current, sketch, job.paint)
  const ref = barFor({ ...job, previous: [] })
  const style = ref ? { fingerprint: ref.f, weights: job.style?.weights } : undefined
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
          review: 1,
          style,
          paint: job.paint,
          ...(sketch ? { source: job.current } : {}),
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
  // A redraw of a sketch has to beat the sketch; a new drawing only has to reach the bar.
  return gated({ versions, failed, usage }, { name: job.name, size: job.size, strokeWidth: job.strokeWidth, previous: sketch ? job.current! : [], siblings: job.siblings, paint: job.paint, style: job.style }, model, deflate)
}

export type RefineJob = {
  name: string
  shapes: Shape[]
  size: number
  strokeWidth: number
  level: RefineLevel
  paint?: IconPaint
  ask?: string
  siblings?: StyleIcon[]
  count?: number
  /**
   * Shape ids to refine one at a time, the rest held still. Each version goes through them in
   * order, so a later part sees the earlier ones already refined. Empty or missing: the whole icon.
   */
  parts?: string[]
  /** The library's fingerprint and bar. Clean up has to beat the drawing and the bar; Tidy only snaps, so it isn't gated. */
  style?: StyleBar
}
/** Refine results; `strayed` counts versions left out because they lost the original's silhouette. */
export type Refined = Made & { strayed: number }

const TIDY = 'Tidy this exact drawing; don\'t redraw it. Keep every shape, its outline and its place. Only snap edges to the half-pixel grid (the grid op), and move or scale the whole drawing so it is centred, sized like the others and inside the edge padding. Don\'t delete, add or reshape anything. Separate parts stay separate, with the gaps between them as drawn, even thin ones.'
const CLEAN = [
  'Clean up this drawing; don\'t redraw it. Keep its silhouette: every part stays where it is, about the same size and outline.',
  'Where a path is messy (wobbly curves, extra points, tiny jags), replace it with a cleaner one that traces the same outline with fewer points: delete it, then add the new path with the same id.',
  'Then fix weight and spacing: thin bits that would vanish, gaps that would close up, edges off the half-pixel grid, ink in the edge padding.',
  'Parts drawn as separate shapes with a gap between them (stacked layers, a limb against a prop) stay separate shapes: keep each gap at least as wide as drawn, trace a new edge alongside its neighbour, never across it, and never merge them.',
  'Work at this canvas size and stroke width; don\'t scale the detail up to suit a bigger grid.',
].join(' ')
const CLEAN_LINES = ['Trace the outline as closely as you can.', 'Simplify a little more: fewer points, smoother curves.', 'Also even out proportions and balance slightly, without moving parts far.']

/**
 * Refine a whole icon, by how far it may go. Tidy and Clean up edit the drawing in place and
 * have to keep its silhouette: a version that strays below the floor is fixed in another round,
 * and left out if it still strays. Redraw draws it again from the current drawing.
 */
export async function refineVersions(job: RefineJob, model: Model, deflate: (b: Uint8Array) => Uint8Array): Promise<Refined> {
  const count = Math.max(1, Math.min(4, job.count ?? 3))
  if (job.level === 'redraw' || !job.shapes.length) {
    const made = await makeVersions({ name: job.name, size: job.size, strokeWidth: job.strokeWidth, ask: job.ask, current: job.shapes, siblings: job.siblings, count, sketch: true, paint: job.paint, style: job.style }, model, deflate)
    return { ...made, strayed: 0 }
  }
  const min = KEEP[job.level]
  // Going from outlines to filled, the silhouette to keep is the filled one, not the thin lines.
  const target = job.paint === 'filled' ? toFilled(job.shapes, job.size, job.strokeWidth).shapes : job.shapes
  const base = job.level === 'tidy' ? TIDY : CLEAN
  const context = styleContext(job.siblings, undefined, false, job.paint)
  const line = (n: number) => (job.level === 'clean' && count > 1 ? CLEAN_LINES[n % CLEAN_LINES.length] : '')
  const review = job.level === 'tidy' ? 0 : 1
  const ref = barFor({ name: job.name, size: job.size, strokeWidth: job.strokeWidth, previous: job.shapes, siblings: job.siblings, paint: job.paint, style: job.style })
  const style = ref ? { fingerprint: ref.f, weights: job.style?.weights } : undefined
  const ids = new Set(job.shapes.map((s) => s.id))
  const parts = (job.parts ?? []).filter((id, i, all) => ids.has(id) && all.indexOf(id) === i)
  const whole = (n: number) =>
    draw(
      {
        shapes: job.shapes,
        size: job.size,
        strokeWidth: job.strokeWidth,
        ask: [`This is "${job.name}".`, base, line(n), job.ask ?? ''].filter(Boolean).join(' '),
        context: context || undefined,
        effort: 'medium',
        rounds: 3,
        review,
        style,
        paint: job.paint,
        keep: { shapes: target, min },
        source: job.shapes,
      },
      model,
      deflate,
    )
  // One part at a time, the rest held still; each part starts from the drawing as the last one left it.
  const byPart = async (n: number): Promise<Draft> => {
    let shapes = job.shapes
    let out: Draft | undefined
    const notes: string[] = []
    let usage = NO_USAGE
    let rounds = 0
    const errors: string[] = []
    for (const id of parts) {
      const label = shapes.find((s) => s.id === id)?.label
      const part = label ? `the ${label} (shape ${id})` : `shape ${id}`
      const d = await draw(
        {
          shapes,
          size: job.size,
          strokeWidth: job.strokeWidth,
          only: [id],
          ask: [`This is "${job.name}". Work on one part only: ${part}. The other shapes are fixed and can't change; keep this part fitting against them, gaps included.`, base, line(n), job.ask ?? ''].filter(Boolean).join(' '),
          context: context || undefined,
          effort: 'medium',
          rounds: 2,
          review,
          style,
          paint: job.paint,
          keep: { shapes: target, min },
          source: job.shapes,
        },
        model,
        deflate,
      )
      shapes = d.shapes
      usage = addUsage(usage, d.usage)
      rounds += d.rounds
      errors.push(...d.errors)
      if (d.note) notes.push(label ? `${label[0].toUpperCase()}${label.slice(1)}: ${d.note}` : d.note)
      out = d
    }
    return { ...out!, shapes, note: notes.join(' '), errors, usage, rounds }
  }
  const runs = await Promise.allSettled(Array.from({ length: count }, (_, n) => (parts.length ? byPart(n) : whole(n))))
  const versions: Draft[] = []
  const failed: string[] = []
  let strayed = 0
  let usage = NO_USAGE
  for (const r of runs) {
    if (r.status === 'rejected') {
      failed.push((r.reason as Error)?.message ?? 'failed')
      continue
    }
    usage = addUsage(usage, r.value.usage)
    if ((r.value.overlap ?? 1) < min) {
      strayed++
      failed.push(`A version lost the original's shape (${Math.round((r.value.overlap ?? 0) * 100)}% overlap) and was left out.`)
    } else versions.push(r.value)
  }
  if (!versions.length && !strayed) throw runs.map((r) => (r as PromiseRejectedResult).reason)[0]
  if (job.level === 'tidy') return { versions, failed, usage, strayed }
  const g = await gated({ versions, failed, usage }, { name: job.name, size: job.size, strokeWidth: job.strokeWidth, previous: job.shapes, siblings: job.siblings, paint: job.paint, style: job.style }, model, deflate)
  return { ...g, strayed }
}

export type SetIcon = { id: string; name: string; shapes: Shape[]; paint?: IconPaint; strokeWidth?: number }
export type SetJob = Omit<RefineJob, 'name' | 'shapes' | 'paint'> & { icons: SetIcon[] }
export type SetResult = { id: string; versions: Draft[]; failed: string[]; strayed: number; error?: string; held?: Draft[]; verdicts?: Verdict[] }
export type RefinedSet = { results: SetResult[]; usage: Usage }

const SET_LINE = 'This icon is refined together with the others named above as one set: make them consistent with each other in stroke weight, corner rounding, size on the canvas, how they sit on the grid and how much detail they carry.'

/**
 * Refine several icons as one set. Each icon is still refined on its own (three options, held to
 * its silhouette at Tidy and Clean up), but sees the others in the set first, then the library's,
 * so they come back matching each other. A few icons run at a time.
 */
export async function refineSet(job: SetJob, model: Model, deflate: (b: Uint8Array) => Uint8Array, atOnce = 3): Promise<RefinedSet> {
  const results: SetResult[] = new Array(job.icons.length)
  let usage = NO_USAGE
  let next = 0
  const one = async (i: number) => {
    const icon = job.icons[i]
    const others = job.icons.filter((x) => x.id !== icon.id && x.shapes.length).map(({ name, shapes }) => ({ name, shapes }))
    try {
      const r = await refineVersions(
        {
          name: icon.name,
          shapes: icon.shapes,
          size: job.size,
          strokeWidth: icon.strokeWidth ?? job.strokeWidth,
          level: job.level,
          paint: icon.paint,
          ask: [SET_LINE, job.ask ?? ''].filter(Boolean).join(' '),
          // The set first, so it wins the four places; the library's own icons fill the rest.
          siblings: [...others.slice(0, 3), ...(job.siblings ?? [])].slice(0, 4),
          count: job.count,
          // The library's bar holds for the whole set; the nearest icons are picked per icon.
          ...(job.style ? { style: { ...job.style, closest: undefined } } : {}),
        },
        model,
        deflate,
      )
      usage = addUsage(usage, r.usage)
      results[i] = { id: icon.id, versions: r.versions, failed: r.failed, strayed: r.strayed, ...(r.held?.length ? { held: r.held, verdicts: r.verdicts } : {}) }
    } catch (e) {
      if (e instanceof ModelError) throw e
      results[i] = { id: icon.id, versions: [], failed: [], strayed: 0, error: (e as Error)?.message || 'failed' }
    }
  }
  const worker = async () => {
    while (next < job.icons.length) await one(next++)
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(atOnce, job.icons.length)) }, worker))
  return { results, usage }
}
