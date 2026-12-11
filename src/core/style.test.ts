import { describe, expect, it } from 'vitest'
import { boundsOf, gridShapes, makeEllipse, makeRect, offGridEdges } from './geometry'
import { KEYLINES, keylineSize } from './guideRules'
import { defaultStroke, newIcon, styleSizes, styleStroke, withStyleSizes } from './model'
import { applyOps } from './ops'
import { checkShapes } from './checks'
import { drawingFor } from '../previewTheme'

describe('library sizes and strokes', () => {
  it('falls back to 16 and 24 with the default strokes', () => {
    expect(styleSizes()).toEqual([16, 24])
    expect(styleSizes({ sizes: [4, 32.5, 9999] })).toEqual([16, 24])
    expect([16, 24, 32, 48].map(defaultStroke)).toEqual([1, 1.5, 2, 3])
    expect(styleStroke({ strokes: { 32: 1.75 } }, 32)).toBe(1.75)
    expect(styleStroke({ strokes: { 32: 0 } }, 32)).toBe(2)
  })

  it('starts new icons with the library sizes and strokes', () => {
    const i = newIcon('Bell', { sizes: [32, 20, 16], strokes: { 20: 1.25 } })
    expect(Object.keys(i.variants).map(Number)).toEqual([16, 20, 32])
    expect(i.variants[20].strokeWidth).toBe(1.25)
    expect(i.variants[32].strokeWidth).toBe(2)
    expect(i.source).toBe(16)
    expect(newIcon('x', { sizes: [20, 32] }).source).toBe(20)
  })

  it('adds missing sizes to an icon without touching the ones it has', () => {
    const i = newIcon('Bell')
    i.variants[24] = { strokeWidth: 1.4, shapes: [] }
    const grown = withStyleSizes(i, { sizes: [16, 24, 32] })
    expect(grown.variants[24]).toEqual({ strokeWidth: 1.4, shapes: [] })
    expect(grown.variants[32]).toEqual({ strokeWidth: 2, shapes: null })
    expect(withStyleSizes(grown, { sizes: [16, 24, 32] })).toBe(grown)
  })
})

describe('keylines at other sizes', () => {
  it('keeps the tables at 16 and 24 and centres on the ½ grid elsewhere', () => {
    const circle = KEYLINES.find((k) => k.id === 'circle')!
    expect(keylineSize(circle, 24)).toEqual([20, 20])
    expect(keylineSize(circle, 48)).toEqual([40, 40])
    for (const size of [20, 28, 32, 40, 48, 64]) {
      for (const k of KEYLINES) {
        for (const v of keylineSize(k, size)) expect(((size - v) / 2) * 2 % 1).toBeCloseTo(0)
      }
    }
  })
})

describe('snapping to the grid', () => {
  it('finds soft edges, counting half the stroke on outlines', () => {
    const filled = makeRect({ x: 2.25, y: 3, w: 10, h: 10 })
    expect(offGridEdges(filled, 1)).toEqual([2.25, 12.25])
    const outline = { ...makeRect({ x: 3, y: 3, w: 10, h: 10 }), fill: false, stroke: true }
    expect(offGridEdges(outline, 1)).toEqual([])
    expect(offGridEdges(outline, 1.5)).toHaveLength(4)
  })

  it('moves and stretches shapes so their ink lands on the grid, keeping curves', () => {
    const ring = { ...makeEllipse({ x: 3.1, y: 2.9, w: 9.7, h: 10.2 }), fill: false, stroke: true }
    const [done] = gridShapes([ring], 1.5)
    expect(offGridEdges(done, 1.5)).toEqual([])
    expect(done.contours[0].nodes.every((n) => n.in && n.out)).toBe(true)
    const b = boundsOf([done])!
    expect(Math.abs(b.w - 9.7)).toBeLessThan(0.6)
    const tidy = makeRect({ x: 2, y: 2, w: 12, h: 12 })
    expect(gridShapes([tidy], 1)[0]).toBe(tidy)
  })

  it('runs as an op and clears the check', () => {
    const a = { ...makeRect({ x: 2.2, y: 2.2, w: 11.3, h: 11.3 }), id: 'a' }
    expect(checkShapes([a], 16, 1).some((f) => /half pixels/.test(f.message))).toBe(true)
    const { shapes, errors } = applyOps([a], [{ op: 'grid', stroke: 1 }], 16)
    expect(errors).toEqual([])
    expect(checkShapes(shapes, 16, 1).some((f) => /half pixels/.test(f.message))).toBe(false)
    expect(applyOps([a], [{ op: 'grid', ids: ['a'] }], 16, ['b']).errors[0]).toMatch(/outside the selection/)
  })
})

describe('preview drawing choice', () => {
  it('uses the nearest drawing, the larger on a tie', () => {
    const i = newIcon('Bell')
    expect(drawingFor(i, 18.4)).toBe(16)
    expect(drawingFor(i, 20)).toBe(24)
    expect(drawingFor(i, 13)).toBe(16)
    const more = withStyleSizes(i, { sizes: [16, 20, 24] })
    expect(drawingFor(more, 19.4)).toBe(20)
    expect(drawingFor(more, 32)).toBe(24)
  })
})
