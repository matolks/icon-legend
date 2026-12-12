import { describe, expect, it } from 'vitest'
import { DEFAULT_LOOK, lookOf, lookToStyle, presetOf, samplesIn, STYLE_PRESETS } from './stylePresets'

describe('style presets', () => {
  it('scales the stroke to each size the library has', () => {
    expect(lookToStyle({ ...DEFAULT_LOOK, stroke: 2 }, { sizes: [16, 24, 48] }).strokes).toEqual({ 16: 1.25, 24: 2, 48: 4 })
  })

  it('reads a library’s look back, and knows its preset', () => {
    for (const p of STYLE_PRESETS) expect(presetOf(lookOf(lookToStyle(p.look)))?.id).toBe(p.id)
    expect(presetOf({ ...DEFAULT_LOOK, stroke: 2.75 })).toBeUndefined()
  })

  it('draws the samples in the look', () => {
    const plain = samplesIn(STYLE_PRESETS.find((p) => p.id === 'clean')!.look)
    const bold = samplesIn(STYLE_PRESETS.find((p) => p.id === 'bold')!.look)
    expect(plain.map((i) => i.name)).toEqual(['Home', 'Search', 'Calendar', 'Chat'])
    expect(plain[0].variants[24].strokeWidth).toBe(1.5)
    expect(plain[2].variants[24].shapes!.some((s) => s.fill)).toBe(false)
    // Filled closes the calendar's frame.
    expect(bold[2].variants[24].shapes!.some((s) => s.fill)).toBe(true)
    // Corners follow the look: the calendar frame is rounded to 2 in Bold.
    expect(bold[2].variants[24].shapes![0].contours[0].nodes.some((n) => n.r === 2)).toBe(true)
  })
})
