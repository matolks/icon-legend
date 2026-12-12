import { describe, expect, it } from 'vitest'
import { makeRect } from './geometry'
import { newIcon, type Icon } from './model'
import { pngName, pngPlan, pngSvg, themeIconColor } from './png'

function drawn(name: string): Icon {
  const icon = newIcon(name)
  icon.variants[16].shapes = [makeRect({ x: 2, y: 2, w: 12, h: 12 })]
  return icon
}

describe('PNG export', () => {
  it('names each density the way apps expect', () => {
    expect(pngName('home/home-24.svg', 1)).toBe('home/home-24.png')
    expect(pngName('home/home-24.svg', 2)).toBe('home/home-24@2x.png')
    expect(pngName('home/home-24.svg', 3)).toBe('home/home-24@3x.png')
  })

  it('bakes in one colour and draws at the pixel size asked', () => {
    const svg = pngSvg('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" stroke="currentColor"><path fill="currentColor"/></svg>', '#ff0000', 72)
    expect(svg).not.toContain('currentColor')
    expect(svg).toContain('stroke="#ff0000"')
    expect(svg).toContain('width="72" height="72"')
    expect(svg).toContain('viewBox="0 0 24 24"')
  })

  it('keeps a colour from breaking the SVG', () => {
    expect(pngSvg('<svg width="1" height="1" stroke="currentColor"/>', '"><script>', 1)).not.toContain('<script>')
  })

  it('makes 1x, 2x and 3x of every size', () => {
    const plan = pngPlan([drawn('Star')], 24, undefined, '#000')
    expect(plan.map((f) => [f.path, f.px])).toEqual([
      ['star/star-24.png', 24],
      ['star/star-24@2x.png', 48],
      ['star/star-24@3x.png', 72],
    ])
    expect(plan[1].svg).toContain('width="48" height="48"')
    expect(pngPlan([drawn('a')], undefined, undefined, '#000')).toHaveLength(6)
  })

  it("defaults to the theme's icon colour", () => {
    expect(themeIconColor()).toMatch(/^#[0-9a-f]{6}$/i)
  })
})
