import { describe, expect, it } from 'vitest'
import { makeEllipse, makeRect } from './geometry'
import { draftFit, fixesFor, inkWeight, redrawHint, issueKey, markedFine, outliers, styleFit, typicalOf, typicalWeight } from './fit'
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

describe('style check order and marks', () => {
  it('puts the furthest off first, not the one with the most issues', () => {
    const near = at24([line(makeEllipse({ x: 2, y: 2, w: 20, h: 20 }))], 'Near', 1.6)
    const far = at24([line(makeEllipse({ x: 2, y: 2, w: 20, h: 20 }))], 'Far', 3)
    const lib: Library = { icons: [near, far], style: { sizes: [24], strokes: { 24: 1.5 } } }
    expect(outliers(lib).map((o) => o.icon.name)).toEqual(['Far', 'Near'])
    expect(outliers(lib)[0].score).toBeGreaterThan(outliers(lib)[1].score)
  })

  it('leaves out icons marked fine until something new is off', () => {
    const icon = at24([line(makeEllipse({ x: 2, y: 2, w: 20, h: 20 }))], 'Thick', 2)
    let lib: Library = { icons: [icon], style: { sizes: [24], strokes: { 24: 1.5 } } }
    const key = issueKey(styleFit(icon, lib))
    lib = { ...lib, style: { ...lib.style, fine: { [icon.id]: key } } }
    expect(outliers(lib)).toEqual([])
    expect(outliers(lib, true)[0].fine).toBe(true)
    // A new kind of issue brings it back.
    lib = { ...lib, style: { ...lib.style, padding: 4 } }
    expect(markedFine(lib, icon.id, styleFit(icon, lib))).toBe(false)
    expect(outliers(lib).map((o) => o.icon.name)).toEqual(['Thick'])
  })

  it('weighs against the reference icons once two are marked', () => {
    const rings = ['A', 'B', 'C', 'D', 'E'].map(ring)
    const blobs = ['X', 'Y'].map((n) => at24([makeEllipse({ x: 2, y: 2, w: 20, h: 20 })], n))
    const lib: Library = { icons: [...rings, ...blobs], style: { references: blobs.map((b) => b.id) } }
    expect(typicalOf(lib)?.from).toBe('references')
    const ringIssue = styleFit(rings[0], lib).find((i) => i.kind === 'weight')
    expect(ringIssue?.message).toMatch(/Lighter than your references/)
  })

  it('flags an icon with far more parts than the rest', () => {
    const rings = ['A', 'B', 'C', 'D', 'E'].map(ring)
    const dots = Array.from({ length: 12 }, (_, n) => line(makeEllipse({ x: 3 + (n % 4) * 5, y: 3 + Math.floor(n / 4) * 6, w: 3, h: 3 })))
    const busy = at24(dots, 'Busy')
    const lib: Library = { icons: [...rings, busy] }
    expect(styleFit(busy, lib).map((i) => i.kind)).toContain('detail')
    expect(styleFit(rings[0], lib).map((i) => i.kind)).not.toContain('detail')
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

  it('checks a new drawing before it joins the library, and says what to fix', () => {
    const lib: Library = { icons: [ring('Circle')], style: { sizes: [16, 24], strokes: { 16: 1, 24: 1.5 }, padding: 1, paint: 'outline' } }
    expect(draftFit([line(makeEllipse({ x: 2, y: 2, w: 20, h: 20 }))], 24, lib)).toEqual([])
    const off = draftFit([{ ...makeRect({ x: 0.5, y: 0.5, w: 23, h: 23 }), fill: true, stroke: false }], 24, lib)
    expect(off.map((i) => i.kind)).toEqual(['padding', 'paint', 'keyline'])
    expect(redrawHint(off)).toMatch(/^Your last try didn't match the library: Runs into the clear space.*Draw it again and fix that\.$/)
    expect(redrawHint([])).toBe('')
  })
})
