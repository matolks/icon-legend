import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { closest, fingerprint, libraryBar, measure, styleScore, whatsOff } from './fingerprint'
import { shapesFor, type Shape } from './model'
import { samplesIn, STYLE_PRESETS } from './stylePresets'
import { svgToShapes } from './svgImport'

const challenge = svgToShapes(readFileSync('src/core/fixtures/challenge-24.svg', 'utf8'), 24)
const lunch = svgToShapes(readFileSync('src/core/fixtures/lunch-16.svg', 'utf8'), 16)

/** A shaky copy: every point and handle nudged, as a rough first draft comes out. */
function shaky(shapes: Shape[], amount = 0.6): Shape[] {
  let k = 1
  const j = () => {
    k = (k * 16807) % 2147483647
    return (k / 2147483647 - 0.5) * 2 * amount
  }
  const nudge = <P extends { x: number; y: number }>(p: P): P => ({ ...p, x: p.x + j(), y: p.y + j() })
  return shapes.map((s) => ({ ...s, contours: s.contours.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...nudge(n), in: n.in && nudge(n.in), out: n.out && nudge(n.out) })) })) }))
}

const library = (id: string) => {
  const icons = samplesIn(STYLE_PRESETS.find((p) => p.id === id)!.look)
  return icons.map((i) => ({ name: i.name, shapes: shapesFor(i, 24), strokeWidth: i.variants[24].strokeWidth }))
}

describe('measuring a drawing', () => {
  it('reads his filled icons: solid weight, thin cut gaps, several parts', () => {
    const c = measure(challenge, 24, 0)
    expect(c.parts).toBeGreaterThanOrEqual(3)
    expect(c.gap).toBeGreaterThan(0.4)
    expect(c.gap).toBeLessThan(1.5)
    expect(c.weight).toBeGreaterThan(1.5)
    const l = measure(lunch, 16, 0)
    // Three stacked layers with thin gaps between them, measured at 24 px scale.
    expect(l.parts).toBeGreaterThanOrEqual(3)
    expect(l.gap).toBeGreaterThan(0.4)
    expect(l.detail).toBeGreaterThan(c.detail / 3)
  })

  it('reads a heavier stroke as heavier', () => {
    const [home] = library('clean')
    expect(measure(home.shapes, 24, 3).weight).toBeGreaterThan(measure(home.shapes, 24, 1.5).weight + 1)
  })
})

describe('the style score', () => {
  for (const id of ['clean', 'soft', 'sharp']) {
    it(`scores a clean icon above a rough or heavy copy of it (${id})`, () => {
      const lib = library(id)
      const ms = lib.map((i) => measure(i.shapes, 24, i.strokeWidth))
      const home = lib.find((i) => i.name === 'Home')!
      // Left out of its own fingerprint, as a new drawing would be.
      const f = fingerprint(ms.filter((_, n) => lib[n] !== home))
      const clean = styleScore(measure(home.shapes, 24, home.strokeWidth), f)
      expect(styleScore(measure(shaky(home.shapes), 24, home.strokeWidth), f)).toBeLessThan(clean)
      expect(styleScore(measure(home.shapes, 24, home.strokeWidth * 2.5), f)).toBeLessThan(clean)
      expect(whatsOff(measure(home.shapes, 24, home.strokeWidth * 2.5), f)).toContain('heavier lines')
    })
  }

  it('scores his filled icon higher against a filled library than an outline one', () => {
    const fit = (id: string) => {
      const lib = library(id)
      return styleScore(measure(challenge, 24, 0), fingerprint(lib.map((i) => measure(i.shapes, 24, i.strokeWidth))))
    }
    expect(fit('bold')).toBeGreaterThan(fit('clean') + 20)
  })

  it('sets the bar from the library itself, and none for fewer than three icons', () => {
    const ms = library('clean').map((i) => measure(i.shapes, 24, i.strokeWidth))
    const bar = libraryBar(ms)
    expect(bar).toBeGreaterThan(0)
    expect(bar).toBeLessThan(100)
    expect(libraryBar(ms.slice(0, 2))).toBe(0)
  })

  it('finds the nearest library icons by their numbers', () => {
    const lib = library('clean')
    const ms = lib.map((i) => measure(i.shapes, 24, i.strokeWidth))
    const f = fingerprint(ms)
    const home = lib.find((i) => i.name === 'Home')!
    const near = closest(measure(shaky(home.shapes, 0.2), 24, home.strokeWidth), lib.map((item, n) => ({ item, metrics: ms[n] })), f, 2)
    expect(near[0].name).toBe('Home')
    expect(near).toHaveLength(2)
  })
})
