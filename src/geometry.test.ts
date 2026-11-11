import { describe, expect, it } from 'vitest'
import {
  alignShapes,
  bakeContour,
  bendSegment,
  boundsOf,
  contourD,
  flipShapes,
  joinEnds,
  makeLine,
  makePolygon,
  makeRect,
  measureGaps,
  nearestOnShape,
  rotateShapes,
  skewShapes,
  starInner,
  toDiamond,
} from './geometry'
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
  it('starts new icons with a 16 source and a 24 that follows it', () => {
    const icon = newIcon()
    expect(icon.source).toBe(16)
    expect(Object.keys(icon.variants)).toEqual(['16', '24'])
    expect(icon.variants[24].shapes).toBeNull()
  })

  it('gives larger sizes a heavier but proportionally lighter stroke', () => {
    expect([16, 24, 32, 48].map(defaultStroke)).toEqual([1.5, 2, 2.5, 3.5])
  })

  it('scales geometry and corner radius from the source size', () => {
    const icon = newIcon()
    icon.variants[16].shapes = [makeRect({ x: 2, y: 2, w: 12, h: 12 }, 2)]
    const s = shapesFor(icon, 24)
    expect(boundsOf(s)).toEqual({ x: 3, y: 3, w: 18, h: 18 })
    expect(s[0].contours[0].nodes[0].r).toBe(3)
  })

  it('keeps a size independent once it has its own drawing', () => {
    const icon = newIcon()
    icon.variants[16].shapes = [makeRect({ x: 0, y: 0, w: 16, h: 16 })]
    icon.variants[24].shapes = [makeRect({ x: 3, y: 3, w: 10, h: 10 })]
    expect(boundsOf(shapesFor(icon, 24))).toEqual({ x: 3, y: 3, w: 10, h: 10 })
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

describe('more shapes', () => {
  const box = { x: 2, y: 4, w: 12, h: 8 }
  const pts = (sh: { contours: { nodes: { x: number; y: number }[] }[] }) => sh.contours[0].nodes.map((n) => [n.x, n.y])

  it('draws a triangle that fills its box with the point at the top', () => {
    const t = makePolygon(box, 3)
    expect(pts(t)).toEqual([[8, 4], [14, 12], [2, 12]])
  })

  it('draws a diamond with a corner in the middle of each side', () => {
    expect(pts(makePolygon(box, 4))).toEqual([[8, 4], [14, 8], [8, 12], [2, 8]])
  })

  it('draws polygons and stars that fill the box', () => {
    expect(boundsOf([makePolygon(box, 6)])).toEqual(box)
    const star = makePolygon(box, 5, starInner(5))
    expect(star.contours[0].nodes).toHaveLength(10)
    expect(boundsOf([star])).toEqual(box)
  })

  it('turns a rectangle into a rhombus in the same box and keeps its corners', () => {
    const d = toDiamond(makeRect(box, 1))!
    expect(pts(d)).toEqual([[8, 4], [14, 8], [8, 12], [2, 8]])
    expect(d.contours[0].nodes[0].r).toBe(1)
    expect(toDiamond(makePolygon(box, 3))).toBeNull()
  })

  it('rotates around a point', () => {
    const [r] = rotateShapes([makeRect({ x: 0, y: 0, w: 4, h: 2 })], { x: 2, y: 1 }, 90)
    expect(boundsOf([r])).toEqual({ x: 1, y: -1, w: 2, h: 4 })
  })

  it('flips and slants around the middle', () => {
    const [f] = flipShapes([makePolygon(box, 3)], { x: 8, y: 8 }, 'y')
    expect(pts(f)[0]).toEqual([8, 12])
    const [k] = skewShapes([makeRect({ x: 0, y: 0, w: 4, h: 4 })], { x: 2, y: 2 }, 45)
    expect(pts(k)).toEqual([[2, 0], [6, 0], [2, 4], [-2, 4]])
  })
})

describe('aligning', () => {
  const big = makeRect({ x: 2, y: 2, w: 12, h: 12 })
  const small = makeRect({ x: 2, y: 9, w: 11.75, h: 4 })

  it('centres a shape inside another even when that lands on an eighth', () => {
    const ref = boundsOf([big, small])!
    const [b, s] = alignShapes([big, small], 'center', ref)
    expect(boundsOf([b])!.x).toBe(2)
    expect(boundsOf([s])!.x).toBe(2.125)
  })

  it('lines up edges and middles', () => {
    const ref = boundsOf([big, small])!
    expect(boundsOf([alignShapes([small], 'top', ref)[0]])!.y).toBe(2)
    expect(boundsOf([alignShapes([small], 'right', ref)[0]])!.x).toBe(2.25)
    expect(boundsOf([alignShapes([small], 'middle', ref)[0]])!.y).toBe(6)
  })

  it('aligns to the canvas when given its box', () => {
    const [s] = alignShapes([small], 'bottom', { x: 0, y: 0, w: 16, h: 16 })
    expect(boundsOf([s])!.y).toBe(12)
  })
})
