import { describe, expect, it } from 'vitest'
import { bakeContour, bendSegment, boundsOf, contourD, joinEnds, makeLine, makeRect, measureGaps, nearestOnShape } from './geometry'
import { defaultStroke, newIcon, shapesFor } from './model'

describe('corner rounding', () => {
  it('turns each square corner into two points', () => {
    const baked = bakeContour(makeRect({ x: 0, y: 0, w: 10, h: 10 }, 2).contours[0])
    expect(baked.nodes).toHaveLength(8)
    expect(baked.nodes[0].x).toBeCloseTo(0)
    expect(baked.nodes[0].y).toBeCloseTo(2)
    expect(baked.nodes[1].x).toBeCloseTo(2)
    expect(baked.nodes[1].y).toBeCloseTo(0)
  })

  it('limits an oversized radius to half the side', () => {
    const baked = bakeContour(makeRect({ x: 0, y: 0, w: 10, h: 10 }, 50).contours[0])
    expect(baked.nodes[1].x).toBeCloseTo(5)
  })

  it('leaves zero-radius shapes untouched', () => {
    expect(contourD(makeRect({ x: 0, y: 0, w: 4, h: 4 }).contours[0])).toBe('M0 0L4 0L4 4L0 4Z')
  })
})

describe('connecting ends', () => {
  it('fuses touching lines into a single path with one shared point', () => {
    const a = makeLine({ x: 0, y: 0 }, { x: 5, y: 0 })
    const b = makeLine({ x: 5, y: 0 }, { x: 5, y: 5 })
    const out = joinEnds([a, b], { shape: a.id, c: 0, atStart: false }, { shape: b.id, c: 0, atStart: true })
    expect(out).toHaveLength(1)
    expect(out[0].contours[0].nodes.map((n) => [n.x, n.y])).toEqual([[0, 0], [5, 0], [5, 5]])
  })

  it('flips a line when its far end is the one being joined', () => {
    const a = makeLine({ x: 0, y: 0 }, { x: 5, y: 0 })
    const b = makeLine({ x: 5, y: 5 }, { x: 5, y: 0 })
    const out = joinEnds([a, b], { shape: a.id, c: 0, atStart: false }, { shape: b.id, c: 0, atStart: false })
    expect(out[0].contours[0].nodes.map((n) => [n.x, n.y])).toEqual([[0, 0], [5, 0], [5, 5]])
  })

  it('closes a path when both ends belong to it', () => {
    const a = makeLine({ x: 0, y: 0 }, { x: 5, y: 0 })
    const out = joinEnds([a], { shape: a.id, c: 0, atStart: false }, { shape: a.id, c: 0, atStart: true })
    expect(out[0].contours[0].closed).toBe(true)
  })
})

describe('measuring spacing', () => {
  const gapsOn = (gaps: ReturnType<typeof measureGaps>, axis: 'x' | 'y') =>
    gaps.filter((g) => g.axis === axis).map((g) => [g.from, g.to, g.wall])

  it('measures to the walls when nothing else is nearby', () => {
    const gaps = measureGaps({ x: 4, y: 6, w: 10, h: 4 }, 0, [], 24)
    expect(gapsOn(gaps, 'x')).toEqual([[0, 4, true], [14, 24, true]])
    expect(gapsOn(gaps, 'y')).toEqual([[0, 6, true], [10, 24, true]])
  })

  it('measures to the nearest shape in that direction, ink to ink', () => {
    const near = { box: { x: 12, y: 0, w: 4, h: 10 }, pad: 1 }
    const far = { box: { x: 20, y: 0, w: 2, h: 10 }, pad: 1 }
    const gaps = measureGaps({ x: 2, y: 2, w: 6, h: 6 }, 1, [far, near], 24)
    expect(gapsOn(gaps, 'x')[1]).toEqual([9, 11, false])
  })

  it('ignores shapes that do not line up with the selection', () => {
    const offToTheSide = { box: { x: 12, y: 20, w: 4, h: 2 }, pad: 0 }
    const gaps = measureGaps({ x: 2, y: 2, w: 6, h: 6 }, 0, [offToTheSide], 24)
    expect(gapsOn(gaps, 'x')[1]).toEqual([8, 24, true])
  })

  it('measures to the inner edge of a shape around the selection', () => {
    const frame = { box: { x: 2, y: 2, w: 20, h: 20 }, pad: 1 }
    const gaps = measureGaps({ x: 10, y: 10, w: 4, h: 4 }, 0, [frame], 24)
    expect(gapsOn(gaps, 'x')).toEqual([[3, 10, false], [14, 21, false]])
  })

  it('reports a negative gap past the wall and skips zero gaps', () => {
    const gaps = measureGaps({ x: -2, y: 0, w: 4, h: 24 }, 0, [], 24)
    expect(gapsOn(gaps, 'x')[0]).toEqual([0, -2, true])
    expect(gapsOn(gaps, 'y')).toEqual([])
  })
})

describe('sizes', () => {
  it('gives larger sizes a heavier stroke', () => {
    expect([16, 20, 24, 32, 48].map(defaultStroke)).toEqual([1.25, 1.5, 1.75, 2.25, 3])
  })

  it('scales geometry and corner radius from the source size', () => {
    const icon = newIcon()
    icon.variants[24].shapes = [makeRect({ x: 2, y: 2, w: 20, h: 20 }, 4)]
    const s = shapesFor(icon, 48)
    expect(boundsOf(s)).toEqual({ x: 4, y: 4, w: 40, h: 40 })
    expect(s[0].contours[0].nodes[0].r).toBe(8)
  })

  it('keeps a size independent once it has its own drawing', () => {
    const icon = newIcon()
    icon.variants[24].shapes = [makeRect({ x: 0, y: 0, w: 24, h: 24 })]
    icon.variants[16].shapes = [makeRect({ x: 3, y: 3, w: 10, h: 10 })]
    expect(boundsOf(shapesFor(icon, 16))).toEqual({ x: 3, y: 3, w: 10, h: 10 })
  })
})

describe('bending a side', () => {
  it('curves a straight side so the grabbed spot follows the cursor', () => {
    const c = makeRect({ x: 0, y: 0, w: 10, h: 10 }).contours[0]
    const bent = bendSegment(c, 0, 0.5, { x: 0, y: 3 })
    const hit = nearestOnShape({ id: 's', contours: [bent], fill: false, stroke: true }, { x: 5, y: 3 })!
    expect(hit.d).toBeLessThan(0.05)
    expect(bent.nodes[0].out).toBeDefined()
    expect(bent.nodes[1].in).toBeDefined()
    expect(bent.nodes[2]).toEqual(c.nodes[2])
  })
})
