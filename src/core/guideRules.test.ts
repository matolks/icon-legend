import { describe, expect, it } from 'vitest'
import { boundsOf, makeEllipse, makeRect } from './geometry'
import { besideOptions, classify, edgePadding, KEYLINES, keylineBox, keylineGuides, keylineSize, MASTERS, matchesFor, onGrid, SPACING, strokeFor } from './guideRules'
import { makeShape } from './shapes'

describe('guide rules', () => {
  it('centres every shape on the canvas and draws it at its listed size', () => {
    for (const m of MASTERS)
      for (const k of KEYLINES) {
        const b = keylineBox(k, m)
        expect(b.x + b.w / 2).toBe(m / 2)
        const drawn = boundsOf([k.make(b)])!
        expect(drawn.w).toBeCloseTo(k.sizes[m][0], 2)
        expect(drawn.h).toBeCloseTo(k.sizes[m][1], 2)
      }
  })

  it('keeps the Material shapes on the ½ grid at both masters', () => {
    for (const m of MASTERS)
      for (const k of KEYLINES.filter((x) => x.source === 'Material keyline')) {
        const b = keylineBox(k, m)
        expect(onGrid(b.x) && onGrid(b.y)).toBe(true)
      }
  })

  it('scales the editor keylines from the 24 grid', () => {
    expect(keylineGuides(24).circle.w).toBe(20)
    expect(keylineGuides(16).square).toEqual({ x: 2, y: 2, w: 12, h: 12 })
  })

  it('works spacing out from the stroke', () => {
    const gap = SPACING.find((r) => r.label.startsWith('Path distance'))!
    expect(gap.value(strokeFor(16), 16)).toBe(2)
    expect(gap.value(strokeFor(24), 24)).toBe(3)
  })
})

describe('matching while editing', () => {
  it('recognises drawn shapes', () => {
    expect(classify(makeEllipse({ x: 2, y: 2, w: 13, h: 13 }))?.k.id).toBe('circle')
    expect(classify(makeRect({ x: 2, y: 2, w: 12, h: 12 }))?.k.id).toBe('square')
    expect(classify(makeRect({ x: 2, y: 2, w: 8, h: 12 }))?.k.id).toBe('tall')
    expect(classify(makeShape('heart', { cleft: 0.5, point: 0.6 }, { x: 1, y: 1, w: 14, h: 13 }))?.k.id).toBe('heart')
  })

  it('sizes matches to look as big as the selection', () => {
    // A keyline circle at 16 (13 across) looks as big as the keyline square, 12.
    const m = matchesFor(makeEllipse({ x: 1.5, y: 1.5, w: 13, h: 13 }), 16)!
    expect(m.looksLike).toEqual([12, 12])
    expect(m.options.find((o) => o.k.id === 'tall')).toMatchObject({ w: 10, h: 13 })
    // Half the size, half the matches.
    const small = matchesFor(makeEllipse({ x: 4, y: 4, w: 6.5, h: 6.5 }), 16)!
    expect(small.looksLike).toEqual([6, 6])
  })

  it('scales the 24 table for other canvas sizes', () => {
    const k = KEYLINES.find((x) => x.id === 'circle')!
    expect(keylineSize(k, 48)).toEqual([40, 40])
  })
})

describe('adding a shape beside another', () => {
  const circle = makeEllipse({ x: 1, y: 5, w: 6, h: 6 })
  const square = KEYLINES.find((k) => k.id === 'square')!
  const wide = KEYLINES.find((k) => k.id === 'wide')!
  const opts = { grid: 0.5, inkGap: 1.5, stroke: 1.5 }

  it('offers smaller sizes whose middles line up on the grid', () => {
    const o = besideOptions(circle, 16, square, 'right', opts)
    expect(o.map((x) => x.h)).toEqual([6, 5, 4, 3])
    for (const x of o) {
      expect(x.y + x.h / 2).toBe(8)
      expect(onGrid(x.y)).toBe(true)
      expect(x.x).toBe(10) // 7 + 1.5 clear + 1.5 stroke
    }
  })

  it('greys out sizes that run off the canvas and tags landmarks', () => {
    const o = besideOptions(circle, 16, square, 'right', opts)
    expect(o.find((x) => x.h === 6)!.fits).toBe(false)
    expect(o.find((x) => x.h === 5)!.fits).toBe(true)
    expect(o[0].tags).toContain('same height')
    expect(o.find((x) => x.h === 3)!.tags).toContain('½')
  })

  it('keeps the shape proportions and lines up centres when stacked', () => {
    const o = besideOptions(circle, 16, wide, 'below', opts)
    expect(o[0]).toMatchObject({ w: 6, h: 4.5 })
    for (const x of o) expect(x.x + x.w / 2).toBe(4)
  })
})

describe('clear space', () => {
  it('scales with the canvas so a lined-up shape stays lined up on every size', () => {
    expect(edgePadding(16)).toBe(1.5)
    expect(edgePadding(24)).toBe(2.25)
    expect(edgePadding(24) / 24).toBe(edgePadding(16) / 16)
  })
})
