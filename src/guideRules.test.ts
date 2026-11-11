import { describe, expect, it } from 'vitest'
import { boundsOf } from './geometry'
import { KEYLINES, keylineBox, keylineGuides, MASTERS, onGrid, SPACING, strokeFor } from './guideRules'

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
    expect(gap.value(strokeFor(16), 16)).toBe(3)
    expect(gap.value(strokeFor(24), 24)).toBe(4)
  })
})
