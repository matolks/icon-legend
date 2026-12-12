import type { Shape } from '../src/core/model'
import { closest, fingerprint, libraryBar, measure, styleScore, whatsOff, type Fingerprint, type Metrics, type Weights } from '../src/core/fingerprint'
import type { IconPaint } from '../src/core/paint'
import { tiles, type Deflate, type Draft } from './agent'
import { completeJson, type Block, type Model, type Usage, NO_USAGE } from './claude'
import { EXAMPLES } from './examples'

/**
 * The better-than gate. A version counts only if it beats both the drawing it came from and the
 * library's own bar, so a rough draft never becomes the standard. Two tests, both must pass:
 * the style score (numbers measured from the drawing against the library's fingerprint), and a
 * judge that sees the versions next to the drawing and the library icons closest to it.
 */

export type LibIcon = { name: string; shapes: Shape[]; strokeWidth?: number }

/** What the app sends: the library's fingerprint and bar, measured over its best icons, and what the person's picks taught. */
export type StyleBar = {
  fingerprint?: Fingerprint
  bar?: number
  weights?: Weights
  /** A line on what the person tends to keep, from their picks. */
  taste?: string
  /** The library icons nearest to this drawing, for the judge to see. */
  closest?: LibIcon[]
}

export type GateJob = {
  name: string
  size: number
  strokeWidth: number
  /** The drawing the versions came from; empty for a new icon. */
  previous: Shape[]
  /** Library icons, used when the app sent no fingerprint. */
  siblings?: LibIcon[]
  paint?: IconPaint
  style?: StyleBar
}

export type Verdict = { version: number; score: number; better: boolean; fits: boolean; why: string }
export type Gated = { kept: Draft[]; held: Draft[]; verdicts: Verdict[]; previous?: number; bar: number; judged: boolean; usage: Usage }

/** The fingerprint to measure against: the app's, else the library icons sent, else his own two icons for a filled library. */
export function barFor(job: GateJob): { f: Fingerprint; bar: number; from: Metrics[] } | null {
  const lib = (job.siblings ?? []).filter((s) => s.shapes.length)
  const ms = lib.map((s) => measure(s.shapes, job.size, s.strokeWidth ?? job.strokeWidth))
  if (job.style?.fingerprint && job.style.fingerprint.n >= 2) return { f: job.style.fingerprint, bar: job.style.bar ?? 0, from: ms }
  if (ms.length >= 3) return { f: fingerprint(ms), bar: libraryBar(ms, job.style?.weights), from: ms }
  if (job.paint === 'filled') {
    const ex = EXAMPLES.map((e) => measure(e.shapes, e.size, 0))
    // Two icons are too few for a bar of their own; they still say what the detail should look like.
    return { f: fingerprint([...ex, ...ms]), bar: 0, from: [...ex, ...ms] }
  }
  return null
}

const JUDGE = `You judge small UI icons for a person who cares a lot about craft. You see a picture and answer in JSON only.

For each version, decide two things:
- "better": is it a better icon than the current drawing it came from? Cleaner curves, steadier weight, gaps that read, detail that holds up at real size, nothing lost that mattered. When there is no current drawing, answer true if it's a finished, careful icon rather than a rough one.
- "fits": does it look like it belongs with the library icons shown: the same weight, corners, amount of detail and fill?

Be strict: a version that is only different, not better, is not better. Reply as {"verdicts":[{"version":1,"better":true,"fits":true,"why":"a few words"}]} with one entry per version.`

function parseVerdicts(text: string, n: number): { version: number; better: boolean; fits: boolean; why: string }[] {
  const a = text.indexOf('{')
  const b = text.lastIndexOf('}')
  if (a < 0 || b <= a) throw new Error('no JSON object in the reply')
  const obj = JSON.parse(text.slice(a, b + 1)) as { verdicts?: unknown }
  if (!Array.isArray(obj.verdicts)) throw new Error('"verdicts" is missing')
  const out = obj.verdicts
    .map((v) => v as { version?: unknown; better?: unknown; fits?: unknown; why?: unknown })
    .filter((v) => typeof v.version === 'number' && v.version >= 1 && v.version <= n)
    .map((v) => ({ version: v.version as number, better: v.better === true, fits: v.fits === true, why: typeof v.why === 'string' ? v.why.slice(0, 200) : '' }))
  if (out.length !== n) throw new Error(`expected ${n} verdicts, one per version`)
  return out
}

/** Points a version may score under the drawing and still count as no worse. */
export const SLACK = 2

export async function gate(drafts: Draft[], job: GateJob, model: Model, deflate: Deflate): Promise<Gated> {
  const { size, strokeWidth } = job
  const ref = barFor(job)
  const weights = job.style?.weights ?? {}
  const score = (shapes: Shape[]) => (ref ? styleScore(measure(shapes, size, strokeWidth), ref.f, weights) : 100)
  const previous = job.previous.length ? score(job.previous) : undefined
  const bar = ref?.bar ?? 0
  const scores = drafts.map((d) => score(d.shapes))

  // The judge sees every version at once, beside the drawing and the library's nearest icons.
  let judged = false
  let usage = NO_USAGE
  let verdicts = drafts.map((_, i) => ({ version: i + 1, better: true, fits: true, why: '' }))
  if (drafts.length && model.images !== false) {
    const near = job.style?.closest?.length
      ? job.style.closest.slice(0, 3)
      : ref && job.siblings?.length
        ? closest(measure(job.previous.length ? job.previous : drafts[0].shapes, size, strokeWidth), job.siblings.map((s, i) => ({ item: s, metrics: ref.from[i] })).filter((x) => x.metrics), ref.f, 3)
        : []
    const top = [...(job.previous.length ? [{ shapes: job.previous, strokeWidth }] : []), ...drafts.map((d) => ({ shapes: d.shapes, strokeWidth }))]
    const rows = [top, ...(near.length ? [near.map((s) => ({ shapes: s.shapes, strokeWidth: s.strokeWidth ?? strokeWidth }))] : [])]
    const layout = [
      `Top row, left to right: ${job.previous.length ? 'the current drawing, then ' : ''}${drafts.map((_, i) => `version ${i + 1}`).join(', ')}.`,
      near.length ? `Bottom row: ${near.length} icons already in the library (${near.map((s) => s.name).join(', ')}), the closest in style.` : 'There are no library icons to compare with yet.',
    ].join(' ')
    const content: Block[] = [
      { type: 'text', text: `The icon is "${job.name}", ${size} px.${job.paint === 'filled' ? ' It is filled: a solid silhouette with the detail cut out of it.' : ''} ${layout}${job.style?.taste ? `\nFrom the person's past picks: ${job.style.taste}` : ''}` },
      tiles(rows, size, deflate, size <= 24 ? 8 : Math.max(2, Math.round(192 / size))),
      { type: 'text', text: `Judge versions 1 to ${drafts.length}.` },
    ]
    try {
      const r = await completeJson(model, { system: JUDGE, messages: [{ role: 'user', content }], effort: 'low' }, (t) => parseVerdicts(t, drafts.length))
      verdicts = r.value
      usage = r.usage
      judged = true
    } catch {
      // No verdict: the numbers alone decide.
    }
  }

  const out: Verdict[] = drafts.map((d, i) => {
    const s = scores[i]
    const v = verdicts.find((x) => x.version === i + 1)!
    // Within a couple of points counts as no worse: measuring pixels wobbles that much, and the
    // numbers can't see a smoother curve. The judge can, and it has to call the version better.
    const beatsDrawing = previous === undefined || s >= previous - SLACK
    const beatsBar = s >= bar
    const better = beatsDrawing && (!judged || v.better)
    const fits = beatsBar && (!judged || v.fits)
    const reasons: string[] = []
    if (!beatsDrawing) reasons.push(`style score ${s}, below the drawing's ${previous}`)
    if (!beatsBar) reasons.push(`style score ${s}, below the library's bar of ${bar}${ref ? ` (${whatsOff(measure(d.shapes, size, strokeWidth), ref.f, weights).join(', ') || 'off overall'})` : ''}`)
    if (judged && !v.better) reasons.push(`not better than the drawing${v.why ? `: ${v.why}` : ''}`)
    if (judged && v.better && !v.fits) reasons.push(`doesn't fit the library${v.why ? `: ${v.why}` : ''}`)
    return { version: i + 1, score: s, better, fits, why: reasons.join('; ') || v.why }
  })
  const pass = (v: Verdict) => v.better && v.fits
  return {
    kept: drafts.filter((_, i) => pass(out[i])),
    held: drafts.filter((_, i) => !pass(out[i])),
    verdicts: out,
    ...(previous === undefined ? {} : { previous }),
    bar,
    judged,
    usage,
  }
}
