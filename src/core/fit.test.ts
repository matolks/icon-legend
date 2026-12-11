import { describe, expect, it } from 'vitest'
import { makeEllipse, makeRect } from './geometry'
import { fixesFor, inkWeight, outliers, styleFit, typicalWeight } from './fit'
import { restyleIcon } from './look'
import { newIcon, withShapes, type Icon, type Library, type Shape } from './model'
import { pickSiblings, referenceSiblings, toggleReference } from './siblings'

const line = (s: Shape): Shape => ({ ...s, fill: false, stroke: true })
const at24 = (shapes: Shape[], name = 'Icon', stroke = 1.5): Icon => withShapes({ ...newIcon(name), source: 24, variants: { 24: { strokeWidth: stroke, shapes: [] } } }, 24, shapes)
const ring = (name: string) => at24([line(makeEllipse({ x: 2, y: 2, w: 20, h: 20 }))], name)

describe('style fit', () => {
  it('finds nothing wrong with an icon drawn to the style', () => {
    const lib: Library = { icons: [ring('Circle')], style: { sizes: [24], strokes: { 24: 1.5 }, padding: 1 } }
    expect(styleFit(lib.icons[0], lib)).toEqual([])
  })

  it('names the stroke, padding, corner and paint that are off, and fixes them', () => {
    const icon = at24([{ ...makeRect({ x: 0.5, y: 0.5, w: 23, h: 23 }, 1), fill: true, stroke: false }], 'Box', 2)
    const lib: Library = { icons: [icon], style: { sizes: [24], strokes: { 24: 1.5 }, padding: 2, corner: 3, paint: 'outline' } }
    const issues = styleFit(icon, lib)
    expect(issues.map((i) => i.kind)).toEqual(['stroke', 'padding', 'corner', 'paint', 'keyline'])
    expect(fixesFor(issues)).toEqual(['strokes', 'padding', 'corner', 'paint'])
    const fixed = restyleIcon(icon, lib.style!, fixesFor(issues)).icon
    expect(styleFit(fixed, lib)).toEqual([])
  })

  it('compares the main keyline shape with its keyline', () => {
    const small = at24([line(makeEllipse({ x: 4, y: 4, w: 16, h: 16 }))], 'Small circle')
    const lib: Library = { icons: [small] }
    expect(styleFit(small, lib)[0].message).toMatch(/circle is 16 × 16; the keyline is 20 × 20/)
  })

  it('weighs icons against the typical one once there are a few', () => {
    const rings = ['A', 'B', 'C', 'D'].map(ring)
    const blob = at24([makeEllipse({ x: 2, y: 2, w: 20, h: 20 })], 'Blob')
    expect(typicalWeight({ icons: rings })).toBeUndefined()
    const lib: Library = { icons: [...rings, blob] }
    expect(inkWeight(blob)).toBeGreaterThan(inkWeight(rings[0]) * 2)
    expect(styleFit(blob, lib).map((i) => i.kind)).toContain('weight')
    expect(outliers(lib).map((o) => o.icon.name)).toEqual(['Blob'])
  })
})

describe('reference icons', () => {
  it('go first to Claude, up to four, and refuse a fifth', () => {
    const icons = ['A', 'B', 'C', 'D', 'E', 'F'].map(ring)
    let lib: Library = { icons }
    for (const i of icons.slice(2)) lib = { ...lib, style: { references: toggleReference(lib, i.id)! } }
    expect(toggleReference(lib, icons[0].id)).toBeNull()
    expect(referenceSiblings(lib, 24).map((s) => s.name)).toEqual(['C', 'D', 'E', 'F'])
    expect(pickSiblings(lib, 24).map((s) => s.name)).toEqual(['C', 'D', 'E', 'F'])
    expect(pickSiblings(lib, 24, icons[2].id).map((s) => s.name)).toEqual(['D', 'E', 'F'])
    expect(toggleReference(lib, icons[3].id)).toEqual([icons[2].id, icons[4].id, icons[5].id])
    expect(pickSiblings({ icons }, 24).map((s) => s.name)).toEqual(['A', 'B', 'C'])
  })
})
