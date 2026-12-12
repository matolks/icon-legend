import { closest, fingerprint, libraryBar, measure, MEASURE_WORDS, MEASURES, offsets, type Fingerprint, type Measure, type Metrics, type Weights } from './fingerprint'
import { shapesFor, type Icon, type Library, type Shape } from './model'
import { referencesOf } from './siblings'

/**
 * What the person's picks teach. Each Keep this one records the version kept and the ones
 * passed over; each Try again records the ones turned down. From those:
 * - weights: a measure counts more in the style score when the version they kept was usually
 *   nearer the library on it than the ones they passed over, and less when it wasn't;
 * - a taste line for the judge, like "keeps versions with more detail than the others".
 * Picks are kept in the browser, per library, the last 60.
 */

export type TastePick = { at: number; kept: Metrics | null; passed: Metrics[] }
type StoreLike = { getItem(k: string): string | null; setItem(k: string, v: string): void }

const MAX = 60
/** Picks before the weights move at all; fewer is noise. */
export const MIN_PICKS = 3
const key = (lib: Library) => `icon-legend.taste.${lib.id ?? 'default'}`

export function readPicks(store: StoreLike | null, lib: Library): TastePick[] {
  try {
    const raw = store?.getItem(key(lib))
    const list = raw ? (JSON.parse(raw) as unknown) : []
    return Array.isArray(list) ? (list as TastePick[]).filter((p) => p && Array.isArray(p.passed)) : []
  } catch {
    return []
  }
}

/** Record one pick. kept null: they turned all of these down (Try again). */
export function recordPick(store: StoreLike | null, lib: Library, kept: Shape[] | null, passed: Shape[][], size: number, strokeWidth: number): TastePick[] {
  const m = (s: Shape[]) => measure(s, size, strokeWidth)
  const others = passed.filter((s) => s.length)
  if (!others.length && !kept) return readPicks(store, lib)
  const list = [...readPicks(store, lib), { at: Date.now(), kept: kept ? m(kept) : null, passed: others.map(m) }].slice(-MAX)
  try {
    store?.setItem(key(lib), JSON.stringify(list))
  } catch {
    // Full or blocked storage: the picks just aren't learned this time.
  }
  return list
}

/** The share of picks agreeing, and how many could say. */
type Tally = { yes: number; of: number }

export function learnTaste(picks: TastePick[], f: Fingerprint): { weights: Weights; taste?: string; picks: number } {
  const chosen = picks.filter((p): p is TastePick & { kept: Metrics } => !!p.kept && p.passed.length > 0)
  const weights: Weights = {}
  const up: Partial<Record<Measure, Tally>> = {}
  const nearer: Partial<Record<Measure, Tally>> = {}
  const add = (t: Partial<Record<Measure, Tally>>, k: Measure, yes: boolean) => {
    const x = (t[k] ??= { yes: 0, of: 0 })
    x.of++
    if (yes) x.yes++
  }
  for (const p of chosen) {
    const zk = offsets(p.kept, f)
    const zp = p.passed.map((m) => offsets(m, f))
    for (const k of MEASURES) {
      const a = zk[k]
      const bs = zp.map((z) => z[k]).filter((v): v is number => v !== undefined)
      if (a === undefined || !bs.length) continue
      const mean = bs.reduce((s, v) => s + v, 0) / bs.length
      // Only where the versions really differed on this measure, by a quarter spread or more.
      if (Math.abs(a - mean) < 0.25) continue
      add(nearer, k, Math.abs(a) < bs.reduce((s, v) => s + Math.abs(v), 0) / bs.length)
      add(up, k, a > mean)
    }
  }
  if (chosen.length >= MIN_PICKS)
    for (const k of MEASURES) {
      const t = nearer[k]
      if (t && t.of >= MIN_PICKS) weights[k] = Math.round((0.5 + (1.5 * t.yes) / t.of) * 100) / 100
    }

  // Directions they lean, in words: kept versions with more of something, or turned down too much of it.
  const lines: string[] = []
  const leaning = (t: Partial<Record<Measure, Tally>>) =>
    MEASURES.flatMap((k) => {
      const x = t[k]
      if (!x || x.of < MIN_PICKS) return []
      const share = x.yes / x.of
      return share >= 0.75 ? [MEASURE_WORDS[k][1]] : share <= 0.25 ? [MEASURE_WORDS[k][0]] : []
    }).slice(0, 3)
  const keeps = leaning(up)
  if (keeps.length) lines.push(`keeps versions with ${keeps.join(', ')} than the ones passed over`)

  const turned: Partial<Record<Measure, Tally>> = {}
  for (const p of picks.filter((x) => !x.kept))
    for (const m of p.passed) {
      const z = offsets(m, f)
      for (const k of MEASURES) if (z[k] !== undefined && Math.abs(z[k]!) > 1) add(turned, k, z[k]! > 0)
    }
  const down = leaning(turned)
  if (down.length) lines.push(`turns down versions with ${down.join(', ')} than the library`)

  const taste = lines.length ? `${lines.join('; ')}.`.replace(/^./, (c) => c.toUpperCase()).slice(0, 400) : undefined
  return { weights, ...(taste ? { taste } : {}), picks: picks.length }
}

/** What the server's better-than gate takes; the same shape as server/gate.ts StyleBar. */
export type StyleBar = {
  fingerprint: Fingerprint
  bar: number
  weights?: Weights
  taste?: string
  closest?: { name: string; shapes: Shape[]; strokeWidth: number }[]
}

/** Measured drawings, so asking again doesn't measure the whole library again. */
const seen = new WeakMap<Shape[], Map<string, Metrics>>()
function metricsOf(shapes: Shape[], size: number, strokeWidth: number): Metrics {
  let m = seen.get(shapes)
  if (!m) seen.set(shapes, (m = new Map()))
  const k = `${size}/${strokeWidth}`
  let v = m.get(k)
  if (!v) m.set(k, (v = measure(shapes.filter((s) => !s.hidden), size, strokeWidth)))
  return v
}

/** At most this many icons make the fingerprint: enough to be steady, few enough to stay quick. */
const SAMPLE = 40

/**
 * The library's style bar at one size: its fingerprint from the reference icons when there are
 * three or more, else from the icons drawn at that size; the bar most of them reach; what the
 * person's picks taught; and the three icons closest to `target`. Undefined with fewer than
 * three icons, so the server falls back to what it has.
 */
export function styleBarFor(lib: Library, size: number, opts: { target?: Shape[]; strokeWidth?: number; not?: string; picks?: TastePick[] } = {}): StyleBar | undefined {
  const usable = (i: Icon) => {
    if (i.id === opts.not) return null
    const shapes = i.variants[size] !== undefined ? shapesFor(i, size) : []
    const visible = shapes.filter((s) => !s.hidden).length
    return visible && visible <= 30 ? { i, shapes, strokeWidth: i.variants[size].strokeWidth } : null
  }
  const pick = (list: Icon[]) => list.map(usable).filter((x): x is NonNullable<ReturnType<typeof usable>> => !!x)
  const refs = pick(referencesOf(lib))
  const icons = (refs.length >= 3 ? refs : [...refs, ...pick(lib.icons.filter((i) => !refs.some((r) => r.i.id === i.id)))]).slice(0, SAMPLE)
  if (icons.length < 3) return undefined
  const ms = icons.map((x) => metricsOf(x.shapes, size, x.strokeWidth))
  const f = fingerprint(ms)
  const learned = learnTaste(opts.picks ?? [], f)
  const target = opts.target?.filter((s) => !s.hidden)
  const near = target?.length
    ? closest(
        measure(target, size, opts.strokeWidth ?? icons[0].strokeWidth),
        icons.map((x, n) => ({ item: x, metrics: ms[n] })),
        f,
        3,
      ).map((x) => ({ name: x.i.name || 'Untitled', shapes: x.shapes.filter((s) => !s.hidden), strokeWidth: x.strokeWidth }))
    : undefined
  return {
    fingerprint: f,
    bar: libraryBar(ms, learned.weights),
    ...(Object.keys(learned.weights).length ? { weights: learned.weights } : {}),
    ...(learned.taste ? { taste: learned.taste } : {}),
    ...(near?.length ? { closest: near } : {}),
  }
}
