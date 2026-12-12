import { describe, expect, it } from 'vitest'
import { holesOf, makeEllipse, makeRect } from './geometry'
import { lineEnds, lookHint, notesHint, lookOfIcon, lookOfLibrary, mergeLook, restyleIcon, restyleLibrary } from './look'
import { newIcon, withShapes, type Icon, type Shape } from './model'
import { svgFor } from './export'

// Closed shapes start filled; most icons here are outlines.
const line = (s: Shape): Shape => ({ ...s, fill: false, stroke: true })
const iconWith = (shapes: Shape[], name = 'Box'): Icon => withShapes({ ...newIcon(name), source: 24, variants: { 24: { strokeWidth: 1.5, shapes: [] } } }, 24, shapes)

describe('library look', () => {
  it('draws round ends unless the style says otherwise', () => {
    expect(lineEnds(undefined)).toEqual({ cap: 'round', join: 'round' })
    const icon = iconWith([makeRect({ x: 4, y: 4, w: 16, h: 16 })])
    expect(svgFor(icon, 24)).toContain('stroke-linecap="round" stroke-linejoin="round"')
    expect(svgFor(icon, 24, { ends: 'butt', joins: 'miter' })).toContain('stroke-linecap="butt" stroke-linejoin="miter"')
  })

  it('sets the radius of rounded corners only', () => {
    const icon = iconWith([makeRect({ x: 4, y: 4, w: 16, h: 16 }, 1), makeRect({ x: 8, y: 8, w: 8, h: 8 })])
    const out = restyleIcon(icon, { corner: 3 }, ['corner']).icon.variants[24].shapes!
    expect(out[0].contours[0].nodes.every((n) => n.r === 3)).toBe(true)
    expect(out[1].contours[0].nodes.every((n) => n.r === 0)).toBe(true)
    // At 16 px the same radius is two thirds as big.
    const small = withShapes({ ...newIcon(), source: 16, variants: { 16: { strokeWidth: 1, shapes: [] } } }, 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 }, 1)])
    expect(restyleIcon(small, { corner: 3 }, ['corner']).icon.variants[16].shapes![0].contours[0].nodes[0].r).toBe(2)
  })

  it('turns filled shapes into outlines but keeps small dots filled', () => {
    const big = { ...makeRect({ x: 4, y: 4, w: 16, h: 16 }), fill: true, stroke: false }
    const dot = { ...makeEllipse({ x: 11, y: 11, w: 2, h: 2 }), fill: true, stroke: false }
    const r = restyleIcon(iconWith([big, dot]), { paint: 'outline' }, ['paint'])
    const [a, b] = r.icon.variants[24].shapes!
    expect(a.fill).toBe(false)
    expect(a.stroke).toBe(true)
    expect(b.fill).toBe(true)
    expect(r.notes.length).toBe(1)
  })

  it('flags filling a shape that has details inside it', () => {
    const r = restyleIcon(iconWith([line(makeRect({ x: 4, y: 4, w: 16, h: 16 })), line(makeRect({ x: 9, y: 9, w: 6, h: 6 }))]), { paint: 'filled' }, ['paint'])
    const shapes = r.icon.variants[24].shapes!
    // One solid frame with the inner square cut out as a hole, not covered over.
    expect(shapes).toHaveLength(1)
    expect(shapes[0].fill).toBe(true)
    expect(holesOf(shapes[0]).some(Boolean)).toBe(true)
    expect(r.notes.join(' ')).toMatch(/inner lines cut out/)
  })

  it('shrinks drawings that run into the clear space, and leaves the rest', () => {
    const wide = iconWith([line(makeRect({ x: 0, y: 6, w: 24, h: 12 }))])
    const r = restyleIcon(wide, { padding: 2 }, ['padding'])
    const s = r.icon.variants[24].shapes![0]
    const xs = s.contours[0].nodes.map((n) => n.x)
    // Ink (path plus half the 1.5 stroke) now starts 2 px in.
    expect(Math.min(...xs)).toBeCloseTo(2.75, 2)
    expect(Math.max(...xs)).toBeCloseTo(21.25, 2)
    expect(r.notes.join(' ')).toMatch(/Shrunk/)
    const fine = iconWith([makeRect({ x: 6, y: 6, w: 12, h: 12 })])
    expect(restyleIcon(fine, { padding: 2 }, ['padding']).icon).toEqual(fine)
  })

  it('sets every size stroke and counts what changed', () => {
    const lib = { icons: [iconWith([makeRect({ x: 4, y: 4, w: 16, h: 16 })])], style: { sizes: [24] } }
    const style = mergeLook(lib.style, { strokes: { 24: 2 } }, ['strokes'])
    const done = restyleLibrary(lib, style, ['strokes'])
    expect(done.changed).toBe(1)
    expect(done.icons[0].variants[24].strokeWidth).toBe(2)
  })

  it('reads the look of an icon and of a library', () => {
    const icon = iconWith([line(makeRect({ x: 2.75, y: 2.75, w: 18.5, h: 18.5 }, 2))])
    const got = lookOfIcon(icon, { sizes: [16, 24] })
    expect(got.style.strokes).toEqual({ 16: 1, 24: 1.5 })
    expect(got.style.corner).toBe(2)
    expect(got.style.paint).toBe('outline')
    expect(got.style.padding).toBe(2)
    expect(got.fields).toEqual(['strokes', 'corner', 'paint', 'padding'])
    expect(lookOfLibrary({ icons: [icon] })).toMatchObject({ corner: 2, padding: 2, outline: 1, filled: 0 })
  })

  it('tells Claude the look in words', () => {
    expect(lookHint(undefined, 24)).toBe('')
    const t = lookHint({ corner: 2, ends: 'square', paint: 'outline', padding: 2, detail: 'low' }, 16)
    expect(t).toContain('about 1.33 px')
    expect(t).toContain('square')
    expect(t).toContain('outlines')
    expect(t).toContain('as few shapes')
  })

  it("sends the person's notes with the look, unless asked not to", () => {
    const style = { corner: 2, about: 'Tab bar icons for a bank', notes: 'Friendly. No text inside icons.' }
    expect(notesHint(style)).toBe('About this library: Tab bar icons for a bank. Style notes from the person: Friendly. No text inside icons.')
    expect(lookHint(style, 24)).toContain('No text inside icons.')
    expect(lookHint(style, 24, false)).not.toContain('No text')
    expect(notesHint({ notes: '  ' })).toBe('')
  })

  it('drops a field set back to its default', () => {
    expect(mergeLook({ paint: 'filled', corner: 2 }, { paint: undefined }, ['paint'])).toEqual({ corner: 2 })
  })
})
