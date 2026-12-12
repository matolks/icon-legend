import { checkShapes, type Finding } from '../src/core/checks'
import type { Shape } from '../src/core/model'
import { applyOps, describeShapes, type Op } from '../src/core/ops'
import { rasterize, textGrid, toPng } from '../src/core/render'
import { svgFor } from '../src/core/export'
import { blobCheck } from '../src/core/filled'
import { overlap, paintRules, type IconPaint } from '../src/core/paint'
import { addUsage, NO_USAGE, ONLY_JSON, type Block, type Effort, type Model, type Msg, type Usage } from './claude'
import { SYSTEM } from './prompt'

/** overlap: how much of the original silhouette the draft kept (0 to 1), when the job asked to keep it. */
export type Draft = { shapes: Shape[]; note: string; errors: string[]; findings: Finding[]; rounds: number; usage: Usage; overlap?: number }

export type DrawJob = {
  shapes: Shape[]
  size: number
  strokeWidth: number
  /** Ids the model may change. Empty or missing: the whole icon. */
  only?: string[]
  /** What the person asked for, in their words. */
  ask: string
  /** Extra context ahead of the ask: style notes, sibling icons. */
  context?: string
  effort?: Effort
  /** Model calls in all. The second and later only happen when the first draft has problems. */
  rounds?: number
  /** Show the model a picture of the icon. Costs a little; helps a lot with shape edits. */
  look?: boolean
  /** Outline or filled: the model gets that style's rules. */
  paint?: IconPaint
  /** Keep this silhouette: a draft whose ink overlaps it less than `min` (0 to 1) is sent back to fix. */
  keep?: { shapes: Shape[]; min: number }
  /** The drawing this one comes from, when it isn't `shapes`: a filled draft must keep its detail as cut-outs. */
  source?: Shape[]
}

type Deflate = (b: Uint8Array) => Uint8Array

/** Pull the first JSON object out of a reply, even if it came wrapped in prose or a code fence. */
export function parseReply(text: string): { note: string; ops: Op[] } {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('no JSON object in the reply')
  const obj = JSON.parse(text.slice(start, end + 1)) as { note?: unknown; ops?: unknown }
  if (!Array.isArray(obj.ops)) throw new Error('"ops" is missing or not a list')
  const bad = obj.ops.findIndex((o) => !o || typeof o !== 'object' || typeof (o as { op?: unknown }).op !== 'string')
  if (bad >= 0) throw new Error(`op ${bad + 1} has no "op" name`)
  return { note: typeof obj.note === 'string' ? obj.note : '', ops: obj.ops as Op[] }
}

const toBase64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** The icon as a PNG block, 8x with a faint pixel grid, so the model can judge alignment. */
export function picture(shapes: Shape[], size: number, strokeWidth: number, deflate: Deflate): Block {
  const scale = size <= 24 ? 12 : Math.max(2, Math.round(288 / size))
  const png = toPng(rasterize(shapes.filter((s) => !s.hidden), size, strokeWidth, scale), deflate, scale)
  return { type: 'image', source: { type: 'base64', media_type: 'image/png', data: toBase64(png) } }
}

/** The drawing as an SVG file, the way it exports. */
export const svgText = (shapes: Shape[], size: number, strokeWidth: number) =>
  svgFor({ id: 'draft', name: 'draft', source: size, variants: { [size]: { strokeWidth, shapes: shapes.filter((s) => !s.hidden) } } }, size).trim()

/**
 * The drawing as the model reads it: its shapes with ids, the same drawing as SVG, and, for a
 * model that can't take pictures, the ink pixel by pixel as text.
 */
export function stateText(shapes: Shape[], size: number, strokeWidth: number, only?: string[], grid = false): string {
  const lines = [`Canvas ${size}x${size}, stroke width ${strokeWidth}.`]
  if (!shapes.length) lines.push('The canvas is empty.')
  else {
    lines.push(`Shapes, bottom to top:\n${JSON.stringify(describeShapes(shapes))}`)
    lines.push(`The same drawing as SVG:\n${svgText(shapes, size, strokeWidth)}`)
    if (grid) lines.push(`How it renders at real size, one character per pixel (# ink, + partly, . empty):\n${textGrid(shapes.filter((s) => !s.hidden), size, strokeWidth)}`)
  }
  if (only?.length) lines.push(`Selected (only these may change): ${JSON.stringify(only)}`)
  return lines.join('\n')
}

const pct = (n: number) => `${Math.round(n * 100)}%`

/**
 * Ask, apply, check, and when the draft has problems show the model what came out and let it
 * fix them. Never throws for a bad reply: it comes back with the errors, so the panel can say
 * what went wrong. Model errors (no key, network, refusal) do throw.
 */
export async function draw(job: DrawJob, model: Model, deflate: Deflate): Promise<Draft> {
  const { size, strokeWidth } = job
  // Text-only backends get no pictures; the shape list carries everything they need.
  const look = (job.look ?? true) && model.images !== false
  const only = job.only?.length ? [...job.only] : undefined
  const rounds = Math.max(1, Math.min(4, job.rounds ?? 2))

  const first: Block[] = [{ type: 'text', text: stateText(job.shapes, size, strokeWidth, only, !look) }]
  if (look && job.shapes.length) first.push(picture(job.shapes, size, strokeWidth, deflate))
  if (job.context) first.push({ type: 'text', text: job.context })
  const rules = paintRules(job.paint, size)
  if (rules) first.push({ type: 'text', text: rules })
  first.push({ type: 'text', text: `Ask: ${job.ask}` })
  const messages: Msg[] = [{ role: 'user', content: first }]

  let shapes = job.shapes
  let note = ''
  let errors: string[] = []
  let findings: Finding[] = []
  let usage = NO_USAGE
  let round = 0
  let kept: number | undefined
  // What a filled draft is checked against: blobCheck has nothing to do if it had no detail.
  const source = job.paint === 'filled' ? (job.source ?? job.keep?.shapes ?? job.shapes) : []

  while (round < rounds) {
    round++
    let ops: Op[] = []
    const before = errors
    // A reply that isn't the JSON asked for gets one retry in the same round, with the reason.
    for (let attempt = 0; attempt < 2; attempt++) {
      const reply = await model.complete({ system: SYSTEM, messages, effort: job.effort ?? 'low' })
      usage = addUsage(usage, reply.usage)
      messages.push({ role: 'assistant', content: reply.text })
      try {
        const parsed = parseReply(reply.text)
        ops = parsed.ops
        note = parsed.note || note
        errors = before
        break
      } catch (e) {
        errors = [`The reply wasn't usable: ${(e as Error).message}.`]
        if (attempt === 0) messages.push({ role: 'user', content: ONLY_JSON((e as Error).message) })
      }
    }
    // An empty list after a fix request means "it's right as it is": keep the earlier report.
    if (ops.length) {
      // The grid and separate ops need the stroke to find the ink's edges; the model needn't know to send it.
      ops = ops.map((o) => ((o.op === 'grid' || o.op === 'separate') && o.stroke === undefined ? { ...o, stroke: strokeWidth } : o))
      const res = applyOps(shapes, ops, size, only)
      shapes = res.shapes
      errors = res.errors
      // Shapes the model adds join the editable set for the next round.
      if (only) only.push(...res.added.filter((id) => !only.includes(id)))
    }
    findings = checkShapes(shapes, size, strokeWidth)
    // A refine has to keep the drawing's silhouette; one that wandered off is sent back.
    if (job.keep) {
      kept = overlap(job.keep.shapes, shapes, size, strokeWidth)
      if (kept < job.keep.min)
        findings = [...findings, { level: 'error', message: `The silhouette strayed from the original: only ${pct(kept)} of the ink still overlaps (keep at least ${pct(job.keep.min)}). Keep each part's outline where it was, and clean it up instead of redrawing it.` }]
    }

    // Filled isn't an outline filled in: a solid that lost the source's detail goes back.
    if (job.paint === 'filled') {
      const blob = blobCheck(source, shapes, size, strokeWidth)
      if (blob) findings = [...findings, { level: 'error', message: blob }]
    }

    const bad = errors.length > 0 || findings.some((f) => f.level === 'error')
    if (!bad || round >= rounds) break

    const fix: Block[] = [{ type: 'text', text: `That was applied. ${stateText(shapes, size, strokeWidth, only, !look)}` }]
    if (look) fix.push(picture(shapes, size, strokeWidth, deflate))
    const problems = [...errors, ...findings.map((f) => `${f.level}: ${f.message}${f.ids ? ` (${f.ids.join(', ')})` : ''}`)]
    fix.push({ type: 'text', text: `Problems:\n- ${problems.join('\n- ')}\nReply with more ops that fix them, applied on top of the current shapes. Reply with "ops": [] if it's right as it is.` })
    messages.push({ role: 'user', content: fix })
  }

  return { shapes, note, errors, findings, rounds: round, usage, ...(kept === undefined ? {} : { overlap: kept }) }
}
