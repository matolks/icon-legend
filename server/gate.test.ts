import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { fingerprint, measure } from '../src/core/fingerprint'
import { shapesFor, type Shape } from '../src/core/model'
import { samplesIn, STYLE_PRESETS } from '../src/core/stylePresets'
import { svgToShapes } from '../src/core/svgImport'
import type { Draft } from './agent'
import { scriptedModel, type Block } from './claude'
import { barFor, gate, type LibIcon } from './gate'
import { styleBarOf } from './routes'

const deflate = (b: Uint8Array) => deflateSync(b)
const challenge = svgToShapes(readFileSync('src/core/fixtures/challenge-24.svg', 'utf8'), 24)
const lib: LibIcon[] = samplesIn(STYLE_PRESETS[0].look).map((i) => ({ name: i.name, shapes: shapesFor(i, 24), strokeWidth: i.variants[24].strokeWidth }))
const home = lib.find((i) => i.name === 'Home')!
const others = lib.filter((i) => i !== home)
const draft = (shapes: Shape[]): Draft => ({ shapes, note: '', errors: [], findings: [], rounds: 1, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } })
const job = { name: 'Home', size: 24, strokeWidth: 1.5, previous: [] as Shape[], siblings: others }
const noPictures = () => Object.assign(scriptedModel([]), { images: false })

describe('the better-than gate', () => {
  it('holds back a version below the library’s bar, by the numbers alone when the model can’t see', async () => {
    const m = noPictures()
    const g = await gate([draft(home.shapes), draft(challenge)], job, m, deflate)
    expect(m.asks).toHaveLength(0)
    expect(g.judged).toBe(false)
    expect(g.kept.map((d) => d.shapes)).toEqual([home.shapes])
    expect(g.held.map((d) => d.shapes)).toEqual([challenge])
    expect(g.verdicts[1].why).toMatch(/below the library's bar/)
    expect(g.verdicts[0].score).toBeGreaterThan(g.verdicts[1].score)
  })

  it('holds back a version that scores below the drawing it came from', async () => {
    const heavier = home.shapes.map((s) => ({ ...s, fill: true }))
    const g = await gate([draft(heavier)], { ...job, previous: home.shapes, style: { bar: 0 } }, noPictures(), deflate)
    expect(g.held).toHaveLength(1)
    expect(g.verdicts[0].why).toMatch(/below the drawing's/)
    expect(g.previous).toBeGreaterThan(g.verdicts[0].score)
  })

  it('shows the judge the drawing, the versions and the closest icons, with his taste, and follows its verdict', async () => {
    const m = scriptedModel([JSON.stringify({ verdicts: [{ version: 1, better: true, fits: true, why: 'cleaner' }, { version: 2, better: false, fits: true, why: 'lumpy curves' }] })])
    const g = await gate([draft(home.shapes), draft(home.shapes)], { ...job, previous: home.shapes, style: { taste: 'Keeps versions with more detail.' } }, m, deflate)
    expect(g.judged).toBe(true)
    expect(g.kept).toHaveLength(1)
    expect(g.verdicts[1].why).toBe('not better than the drawing: lumpy curves')
    const blocks = m.asks[0].messages[0].content as Block[]
    expect(blocks.some((b) => b.type === 'image')).toBe(true)
    const text = blocks.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(' ')
    expect(text).toMatch(/the current drawing, then version 1, version 2/)
    expect(text).toMatch(/Bottom row: 3 icons already in the library/)
    expect(text).toContain('Keeps versions with more detail.')
  })

  it('falls back to the numbers when the judge’s reply is unusable', async () => {
    const m = scriptedModel(['no idea', 'still no idea'])
    const g = await gate([draft(home.shapes)], job, m, deflate)
    expect(g.judged).toBe(false)
    expect(g.kept).toHaveLength(1)
  })

  it('uses the app’s fingerprint first, and his two filled icons for a filled icon with no library', () => {
    const f = fingerprint(others.map((i) => measure(i.shapes, 24, 1.5)))
    expect(barFor({ ...job, style: { fingerprint: f, bar: 42 } })).toMatchObject({ bar: 42, f })
    expect(barFor({ ...job, siblings: [] })).toBeNull()
    const filled = barFor({ ...job, siblings: [], paint: 'filled' })!
    expect(filled.bar).toBe(0)
    expect(filled.f.n).toBeGreaterThanOrEqual(2)
  })
})

describe('the style bar from the app', () => {
  it('keeps what is well formed and drops the rest', () => {
    const got = styleBarOf({
      fingerprint: { n: 4, mid: { weight: 1.5, nonsense: 3 }, spread: { weight: 0.3 } },
      bar: 140,
      weights: { detail: 9, weight: 'x' },
      taste: `  ${'a'.repeat(500)}  `,
      closest: [{ name: 'Home', shapes: home.shapes, strokeWidth: 1.5 }, { name: 'bad' }, ...Array(5).fill({ name: 'Home', shapes: home.shapes })],
    })!
    expect(got.fingerprint).toEqual({ n: 4, mid: { weight: 1.5 }, spread: { weight: 0.3 } })
    expect(got.bar).toBe(100)
    expect(got.weights).toEqual({ detail: 3 })
    expect(got.taste).toHaveLength(400)
    expect(got.closest).toHaveLength(3)
    expect(styleBarOf('nope')).toBeUndefined()
    expect(styleBarOf({})).toBeUndefined()
  })
})
