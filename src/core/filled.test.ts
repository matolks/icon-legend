import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { blobCheck, blobLimit, cutouts, cutWidth, hasDetail, innerDetail, pieces, toFilled } from './filled'
import { gridShapes, shapeD } from './geometry'
import { restyleIcon } from './look'
import type { Shape } from './model'
import { rasterize } from './render'
import { SAMPLE_NAMES, sampleIcon, samplesIn } from './stylePresets'
import { svgToShapes } from './svgImport'

// Vince's filled icon: a figure drawn as solids with the detail left as gaps.
const challenge = svgToShapes(readFileSync('src/core/fixtures/challenge-24.svg', 'utf8'), 24)
const look = { stroke: 2, corner: 2 }
const outline = samplesIn({ ...look, paint: 'outline' }).map((i) => i.variants[24].shapes!)
const filled = samplesIn({ ...look, paint: 'filled' }).map((i) => i.variants[24].shapes!)
const at = (name: string, set: Shape[][]) => set[SAMPLE_NAMES.indexOf(name)]
// What the Filled button used to do: fill every closed outline where it stood.
const filledIn = (shapes: Shape[]) => shapes.map((s) => (s.contours.every((c) => c.closed) ? { ...s, fill: true, stroke: true } : s))
const inkAt = (shapes: Shape[], x: number, y: number) => {
  const r = rasterize(shapes, 24, 2, 4, 1)
  return r.ink[Math.floor(y * 4) * r.w + Math.floor(x * 4)] > 127
}

describe('filled samples', () => {
  it('draws each one as a solid with its detail cut out', () => {
    for (const shapes of filled) {
      expect(shapes.every((s) => s.fill && !s.stroke)).toBe(true)
      expect(cutouts(shapes, 24, 2)).toBeGreaterThanOrEqual(blobLimit(24))
    }
  })

  it('reads as detailed as Vince’s own filled icon, where filling in the outlines did not', () => {
    const his = cutouts(challenge, 24, 2.47)
    expect(his).toBeGreaterThan(blobLimit(24))
    for (const name of ['Calendar', 'Chat']) {
      expect(cutouts(at(name, filled), 24, 2)).toBeGreaterThan(blobLimit(24))
      expect(cutouts(filledIn(at(name, outline)), 24, 2)).toBeLessThan(blobLimit(24))
    }
  })

  it('cuts gaps at least 1.5 px wide at 24', () => {
    expect(cutWidth(24, 1)).toBe(1.5)
    expect(cutWidth(24, 2)).toBe(2)
    expect(cutWidth(48, 1)).toBe(3)
    // The divider under the calendar's header is open all the way across.
    expect(inkAt(at('Calendar', filled), 12, 9.5)).toBe(false)
    expect(inkAt(at('Calendar', filled), 12, 7)).toBe(true)
  })
})

describe('turning outlines into a filled icon', () => {
  it('fills the outer edge and cuts the inside lines out', () => {
    const cal = toFilled(at('Calendar', outline), 24, 2)
    expect(cal.changed).toBe(true)
    expect(cal.shapes).toHaveLength(1)
    expect(cal.shapes[0].fill && !cal.shapes[0].stroke).toBe(true)
    expect(inkAt(cal.shapes, 12, 15)).toBe(true) // the body is solid
    expect(inkAt(cal.shapes, 12, 10)).toBe(false) // the header line is a gap
    expect(cutouts(cal.shapes, 24, 2)).toBeGreaterThan(blobLimit(24))
  })

  it('turns an inner shape into a hole and closes a roof or a tail onto the body', () => {
    const home = toFilled(at('Home', outline), 24, 2).shapes
    expect(inkAt(home, 12, 6)).toBe(true) // under the roof is solid now
    expect(inkAt(home, 12, 19)).toBe(false) // the door is cut out
    const chat = toFilled(at('Chat', outline), 24, 2).shapes
    expect(inkAt(chat, 9, 18.5)).toBe(true) // the tail is filled in
  })

  it('keeps a dot inside a solid, with a gap round it', () => {
    const svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/></svg>'
    const made = toFilled(svgToShapes(svg, 24), 24, 2).shapes
    expect(inkAt(made, 12, 12)).toBe(true)
    expect(inkAt(made, 12, 14.25)).toBe(false)
    expect(inkAt(made, 12, 18)).toBe(true)
  })

  it('leaves a drawing that is already filled alone', () => {
    expect(toFilled(challenge, 24, 2.47)).toMatchObject({ changed: false, shapes: challenge })
  })

  it('knows which outlines have detail inside', () => {
    expect(innerDetail(at('Calendar', outline), 2)).toBeGreaterThan(0)
    expect(innerDetail(at('Search', outline), 2)).toBe(0)
    expect(hasDetail(challenge, 24, 2.47)).toBe(true)
  })
})

describe('the blob check', () => {
  const disc = svgToShapes('<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="currentColor"/></svg>', 24)

  it('flags a filled result with no cut-outs when the source had detail', () => {
    expect(blobCheck(at('Calendar', outline), filledIn(at('Calendar', outline)), 24, 2)).toMatch(/filled blob/)
    expect(blobCheck(challenge, disc, 24, 2.47)).toMatch(/at least 2.5 px/)
  })

  it('passes a result that keeps the detail, or a source that had none', () => {
    expect(blobCheck(at('Calendar', outline), toFilled(at('Calendar', outline), 24, 2).shapes, 24, 2)).toBeNull()
    expect(blobCheck(challenge, challenge, 24, 2.47)).toBeNull()
    expect(blobCheck(at('Search', outline), disc, 24, 2)).toBeNull()
  })
})

describe('restyling to filled', () => {
  it('converts properly and says so', () => {
    const icon = sampleIcon('Calendar', at('Calendar', outline), { ...look, paint: 'outline' })
    const r = restyleIcon(icon, { paint: 'filled' }, ['paint'])
    const shapes = r.icon.variants[24].shapes!
    expect(shapes).toHaveLength(1)
    expect(cutouts(shapes, 24, 2)).toBeGreaterThan(blobLimit(24))
    expect(r.notes.join(' ')).toMatch(/inner lines cut out/)
  })

  it('warns when it fills a shape that had nothing inside', () => {
    const icon = sampleIcon('Search', at('Search', outline), { ...look, paint: 'outline' })
    expect(restyleIcon(icon, { paint: 'filled' }, ['paint']).notes.join(' ')).toMatch(/nothing inside/)
  })
})

describe('separate parts', () => {
  const lunch = svgToShapes(readFileSync('src/core/fixtures/lunch-16.svg', 'utf8'), 16)
  const square = (id: string, x: number, y: number, w: number): Shape => ({ id, contours: [{ closed: true, nodes: [[x, y], [x + w, y], [x + w, y + w], [x, y + w]].map(([a, b]) => ({ x: a, y: b, r: 0 })) }], fill: false, stroke: true })

  it('keeps a gap where two outlined objects overlap, instead of fusing them', () => {
    const two = [square('a', 3, 3, 10), square('b', 9, 9, 10)]
    const made = toFilled(two, 24, 1.5).shapes
    expect(pieces(made, 24, 1.5)).toBe(2)
  })

  it('counts his icons’ separate pieces', () => {
    expect(pieces(challenge, 24, 2.47)).toBe(4)
    expect(pieces(lunch, 16, 0.75)).toBe(3)
  })

  it('flags filled parts that stood apart and now touch, like the arm against the boulder', () => {
    expect(blobCheck(challenge, challenge, 24, 2.47)).toBeNull()
    expect(blobCheck(lunch, lunch, 16, 0.75)).toBeNull()
    // One solid bar across the middle joins every part into one.
    const bar: Shape = { ...square('bar', 2, 10, 20), contours: [{ closed: true, nodes: [[2, 10], [22, 10], [22, 13], [2, 13]].map(([x, y]) => ({ x, y, r: 0 })) }], fill: true, stroke: false }
    expect(blobCheck(challenge, [...challenge, bar], 24, 2.47)).toMatch(/stood apart/)
  })

  it('snaps stacked filled layers as one, so the thin gaps between them stay', () => {
    const snapped = gridShapes(lunch, 0.75)
    expect(pieces(snapped, 16, 0.75)).toBe(3)
    // Each part still moves onto the grid with the rest.
    expect(snapped.map((s) => shapeD(s))).not.toEqual(lunch.map((s) => shapeD(s)))
  })
})
