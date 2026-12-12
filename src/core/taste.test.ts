import { describe, expect, it } from 'vitest'
import { fingerprint, measure, type Metrics } from './fingerprint'
import { newIcon, shapesFor, type Library } from './model'
import { samplesIn, STYLE_PRESETS } from './stylePresets'
import { learnTaste, readPicks, recordPick, styleBarFor, type TastePick } from './taste'

const clean = samplesIn(STYLE_PRESETS[0].look)
const lib: Library = { id: 'lib1', icons: clean }
const ms = clean.map((i) => measure(shapesFor(i, 24), 24, i.variants[24].strokeWidth))
const f = fingerprint(ms)
const home = ms[0]
const more = (m: Metrics, k: 'detail' | 'weight', by: number): Metrics => ({ ...m, [k]: m[k] + by })

const memory = () => {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
}

describe('learning from picks', () => {
  it('learns nothing from too few picks', () => {
    const picks: TastePick[] = [{ at: 1, kept: more(home, 'detail', 3), passed: [home] }]
    expect(learnTaste(picks, f)).toEqual({ weights: {}, picks: 1 })
  })

  it('learns that he keeps the more detailed version, and weighs detail by how often that sat nearer the library', () => {
    const picks: TastePick[] = [1, 2, 3, 4].map((at) => ({ at, kept: more(home, 'detail', 3), passed: [home, more(home, 'detail', -1)] }))
    const t = learnTaste(picks, f)
    expect(t.taste).toMatch(/^Keeps versions with more detail than the ones passed over/)
    expect(t.weights.detail).toBeGreaterThanOrEqual(0.5)
    expect(t.weights.detail).toBeLessThanOrEqual(2)
  })

  it('learns what he turns down with Try again', () => {
    const picks: TastePick[] = [1, 2, 3].map((at) => ({ at, kept: null, passed: [more(home, 'weight', 3)] }))
    expect(learnTaste(picks, f).taste).toMatch(/turns down versions with heavier lines/i)
  })

  it('keeps picks per library, the newest 60', () => {
    const store = memory()
    const [a, b] = [shapesFor(clean[0], 24), shapesFor(clean[1], 24)]
    for (let n = 0; n < 62; n++) recordPick(store, lib, a, [b], 24, 1.5)
    recordPick(store, lib, null, [b], 24, 1.5)
    const got = readPicks(store, lib)
    expect(got).toHaveLength(60)
    expect(got.at(-1)!.kept).toBeNull()
    expect(readPicks(store, { ...lib, id: 'other' })).toEqual([])
    expect(readPicks({ getItem: () => 'not json', setItem: () => {} }, lib)).toEqual([])
  })
})

describe('the style bar the app sends', () => {
  it('needs three icons at that size', () => {
    expect(styleBarFor({ icons: clean.slice(0, 2) }, 24)).toBeUndefined()
    expect(styleBarFor({ icons: [...clean.slice(0, 2), newIcon('Empty')] }, 24)).toBeUndefined()
  })

  it('measures the library, sets a bar and finds the icons closest to the drawing', () => {
    const bar = styleBarFor(lib, 24, { target: shapesFor(clean[0], 24), not: clean[0].id })!
    expect(bar.fingerprint.n).toBe(3)
    expect(bar.bar).toBeGreaterThanOrEqual(0)
    expect(bar.closest?.length).toBe(3)
    expect(bar.closest!.map((c) => c.name)).not.toContain('Home')
    expect(bar.closest![0].strokeWidth).toBe(1.5)
  })

  it('carries the taste and weights once there are enough picks', () => {
    const picks: TastePick[] = [1, 2, 3, 4].map((at) => ({ at, kept: more(home, 'detail', 3), passed: [home] }))
    const bar = styleBarFor(lib, 24, { picks })!
    expect(bar.taste).toMatch(/more detail/)
    expect(bar.weights?.detail).toBeDefined()
  })
})
