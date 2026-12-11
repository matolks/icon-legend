import { describe, expect, it } from 'vitest'
import { contrast, contrastIssues, paletteFrom } from './palette'
import { isColor } from './theme'

describe('palette from one accent', () => {
  it('measures contrast like WCAG', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 0)
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5)
    expect(contrast('nope', '#fff')).toBeNull()
  })

  it('builds readable light and dark palettes, even from a pale or dark accent', () => {
    for (const accent of ['#2563eb', '#fde047', '#0b1d3a', '#c9006a', 'hsl(150 60% 45%)']) {
      for (const mode of ['light', 'dark'] as const) {
        const p = paletteFrom(accent, mode)
        expect(Object.values(p).every(isColor)).toBe(true)
        expect(contrastIssues(p)).toEqual([])
      }
    }
  })

  it('flags text that is hard to read', () => {
    const p = { ...paletteFrom('#2563eb', 'light'), text: '#dddddd' }
    expect(contrastIssues(p).map((i) => i.what)).toContain('Text on background')
  })
})
