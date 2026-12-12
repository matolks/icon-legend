import { checkShapes, type Finding } from '../src/core/checks'
import type { Shape } from '../src/core/model'
import { applyOps, describeShapes, withStroke, type Op } from '../src/core/ops'
import { rasterize, textGrid, toPng } from '../src/core/render'
import { svgFor } from '../src/core/export'
import { blobCheck } from '../src/core/filled'
import { keylineCheck } from '../src/core/craft'
import { overlap, paintRules, type IconPaint } from '../src/core/paint'
import { measure, styleScore, type Fingerprint, type Weights } from '../src/core/fingerprint'
import { addUsage, NO_USAGE, ONLY_JSON, type Block, type Effort, type Model, type Msg, type Usage } from './claude'
import { SYSTEM } from './prompt'

/** overlap: how much of the original silhouette the draft kept (0 to 1), when the job asked to keep it. */
/** `score`: the style score against the library's fingerprint, when there is one (0 to 100). */
export type Draft = { shapes: Shape[]; note: string; errors: string[]; findings: Finding[]; rounds: number; usage: Usage; overlap?: number; score?: number; why?: string }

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
  /**
   * Look-and-fix rounds after the draft is through its checks (0 to 2): the model sees its draft
   * enlarged beside the drawing it started from, names what's off and fixes only that. Only for
   * models that take pictures; a fix that breaks a check is dropped.
   */
  review?: number
  /** The library's fingerprint: a look-and-fix change that moves the drawing away from it is dropped. */
  style?: { fingerprint: Fingerprint; weights?: Weights }
}

export type Deflate = (b: Uint8Array) => Uint8Array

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

/**
 * Two drawings side by side in one PNG, at the same enlarged scale with the pixel grid: the one
 * it started from on the left, the draft on the right. With nothing to start from, the draft alone.
 */
export function compare(before: Shape[], after: Shape[], size: number, strokeWidth: number, deflate: Deflate): Block {
  if (!before.length) return picture(after, size, strokeWidth, deflate)
  return tiles([[{ shapes: before, strokeWidth }, { shapes: after, strokeWidth }]], size, deflate)
}

/**
 * Drawings laid out in rows in one PNG, all at the same enlarged scale with the pixel grid. A
 * blank cell between tiles keeps the grid lined up on every one; a short row leaves blanks.
 */
export function tiles(rows: { shapes: Shape[]; strokeWidth: number }[][], size: number, deflate: Deflate, scale = size <= 24 ? 12 : Math.max(2, Math.round(288 / size))): Block {
  const cell = Math.round(size * scale)
  const across = Math.max(...rows.map((r) => r.length))
  const w = across * cell + (across - 1) * scale
  const h = rows.length * cell + (rows.length - 1) * scale
  const ink = new Uint8Array(w * h)
  rows.forEach((row, ry) =>
    row.forEach((t, rx) => {
      const r = rasterize(t.shapes.filter((s) => !s.hidden), size, t.strokeWidth, scale)
      const x0 = rx * (cell + scale)
      const y0 = ry * (cell + scale)
      for (let y = 0; y < r.h; y++) ink.set(r.ink.subarray(y * r.w, (y + 1) * r.w), (y0 + y) * w + x0)
    }),
  )
  const png = toPng({ w, h, ink }, deflate, scale)
  return { type: 'image', source: { type: 'base64', media_type: 'image/png', data: toBase64(png) } }
}

const REVIEW = (size: number, side: boolean) =>
  `${side ? `Left: the drawing you started from. Right: your draft. Both are ${size} px, enlarged on the pixel grid.` : `Your draft, ${size} px, enlarged on the pixel grid.`} Look hard at it against the ask${side ? ' and the original' : ''}: name up to three things that are off (in "note", a few words each), like a lumpy curve, a gap that closed, a part that lost its detail, a weight that doesn't match. Then fix only those, with ops on top of the current shapes. Leave everything else exactly as it is. If nothing is off, reply with "ops": [].`

/** The drawing as an SVG file, the way it exports. */
export const svgText = (shapes: Shape[], size: number, strokeWidth: number) =>
  svgFor({ id: 'draft', name: 'draft', source: size, variants: { [size]: { strokeWidth, shapes: shapes.filter((s) => !s.hidden) } } }, size).trim()

/**
 * The drawing as the model reads it: its shapes with ids, the same drawing as SVG, and, for a
 * model that can't take pictures, the ink pixel by pixel as text.
 */
/** The editor's checks, plus the keyline, which the editor shows in its Style fit instead. */
const draftChecks = (shapes: Shape[], size: number, strokeWidth: number): Finding[] => {
  const key = keylineCheck(shapes.filter((s) => !s.hidden), size)
  return [...checkShapes(shapes, size, strokeWidth), ...(key ? [key] : [])]
}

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
      ops = withStroke(ops, strokeWidth)
      const res = applyOps(shapes, ops, size, only)
      shapes = res.shapes
      errors = res.errors
      // Shapes the model adds join the editable set for the next round.
      if (only) only.push(...res.added.filter((id) => !only.includes(id)))
    }
    findings = draftChecks(shapes, size, strokeWidth)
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

  // Look and fix: the draft beside where it started, enlarged; fix only what's named.
  const reviews = look ? Math.max(0, Math.min(2, job.review ?? 0)) : 0
  const clean = () => errors.length === 0 && !findings.some((f) => f.level === 'error')
  for (let r = 0; r < reviews && clean(); r++) {
    const start = job.keep?.shapes ?? job.shapes
    messages.push({ role: 'user', content: [{ type: 'text', text: `That was applied. ${stateText(shapes, size, strokeWidth, only, false)}` }, compare(start, shapes, size, strokeWidth, deflate), { type: 'text', text: REVIEW(size, start.length > 0) }] })
    // A look that fails costs the look, not the draft.
    let reply: Awaited<ReturnType<Model['complete']>>
    try {
      reply = await model.complete({ system: SYSTEM, messages, effort: job.effort ?? 'low' })
    } catch {
      messages.pop()
      break
    }
    usage = addUsage(usage, reply.usage)
    messages.push({ role: 'assistant', content: reply.text })
    round++
    let parsed: { note: string; ops: Op[] }
    try {
      parsed = parseReply(reply.text)
    } catch {
      break
    }
    if (!parsed.ops.length) break
    const res = applyOps(shapes, withStroke(parsed.ops, strokeWidth), size, only)
    if (res.errors.length) break
    let next = draftChecks(res.shapes, size, strokeWidth)
    let nextKept = kept
    if (job.keep) {
      nextKept = overlap(job.keep.shapes, res.shapes, size, strokeWidth)
      if (nextKept < job.keep.min) next = [...next, { level: 'error', message: 'strayed' }]
    }
    if (job.paint === 'filled' && blobCheck(source, res.shapes, size, strokeWidth)) next = [...next, { level: 'error', message: 'blob' }]
    // A fix that breaks a check isn't a fix: keep the draft as it was. Nor is one that moves it away from the library's style.
    if (next.some((f) => f.level === 'error')) break
    if (job.style) {
      const was = styleScore(measure(shapes, size, strokeWidth), job.style.fingerprint, job.style.weights)
      if (styleScore(measure(res.shapes, size, strokeWidth), job.style.fingerprint, job.style.weights) < was) break
    }
    shapes = res.shapes
    findings = next
    kept = nextKept
    if (only) only.push(...res.added.filter((id) => !only.includes(id)))
    if (parsed.note) note = note ? `${note} Then: ${parsed.note}` : parsed.note
  }

  return { shapes, note, errors, findings, rounds: round, usage, ...(kept === undefined ? {} : { overlap: kept }) }
}
