import { describe, expect, it } from 'vitest'
import { bridge, combine, flatten, makeLive, relive, simplifyContour } from './boolean'
import { boundsOf, contourD, makeEllipse, makeRect, mapPoints, shapeD } from './geometry'
import type { Contour } from './model'

const left = () => makeRect({ x: 2, y: 2, w: 12, h: 12 })
const right = () => makeRect({ x: 8, y: 8, w: 12, h: 12 })

describe('combining shapes', () => {
  it('merges overlapping shapes into one flat path', () => {
    const out = combine([left(), right()], 'unite')!
    expect(out.contours).toHaveLength(1)
    expect(out.contours[0].nodes).toHaveLength(8)
    expect(boundsOf([out])).toEqual({ x: 2, y: 2, w: 18, h: 18 })
  })

  it('cuts the upper shape out of the lower one', () => {
    const out = combine([left(), right()], 'subtract')!
    expect(out.contours).toHaveLength(1)
    expect(boundsOf([out])).toEqual({ x: 2, y: 2, w: 12, h: 12 })
    expect(out.contours[0].nodes).toHaveLength(6)
  })

  it('keeps only the overlap', () => {
    const out = combine([left(), right()], 'intersect')!
    expect(boundsOf([out])).toEqual({ x: 8, y: 8, w: 6, h: 6 })
  })

  it('removes the overlap and keeps both remaining parts', () => {
    const out = combine([left(), right()], 'exclude')!
    expect(boundsOf([out])).toEqual({ x: 2, y: 2, w: 18, h: 18 })
    expect(out.contours).toHaveLength(2)
    expect(out.fill).toBe(true)
  })

  it('reports when nothing is left', () => {
    const far = makeRect({ x: 30, y: 30, w: 4, h: 4 })
    expect(combine([left(), far], 'intersect')).toBeNull()
  })

  it('punches a hole when one shape sits inside another', () => {
    const out = combine([makeRect({ x: 0, y: 0, w: 20, h: 20 }), makeEllipse({ x: 5, y: 5, w: 10, h: 10 })], 'subtract')!
    expect(out.contours).toHaveLength(2)
  })

  it('writes less path data than the separate shapes', () => {
    const a = left()
    const b = right()
    const circle = makeEllipse({ x: 6, y: 6, w: 8, h: 8 })
    const out = combine([a, b, circle], 'unite')!
    expect(shapeD(out).length).toBeLessThan(shapeD(a).length + shapeD(b).length + shapeD(circle).length)
  })
})

describe('cleaning up points', () => {
  const contour = (pts: number[][], closed = true): Contour => ({ closed, nodes: pts.map(([x, y]) => ({ x, y, r: 0 })) })

  it('drops points on a straight run', () => {
    expect(contourD(simplifyContour(contour([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]])))).toBe('M0 0L10 0L10 10L0 10Z')
  })

  it('merges repeated points', () => {
    expect(simplifyContour(contour([[0, 0], [10, 0], [10, 0], [10, 10], [0, 0]])).nodes).toHaveLength(3)
  })

  it('keeps the ends of an open path', () => {
    expect(simplifyContour(contour([[0, 0], [5, 0], [10, 0]], false)).nodes).toHaveLength(2)
  })

  it('keeps a point where the line doubles back', () => {
    expect(simplifyContour(contour([[0, 0], [10, 0], [5, 0]], false)).nodes).toHaveLength(3)
  })
})

describe('bridging two shapes', () => {
  it('joins a head and shoulders into one outline with straight sides between them', () => {
    const head = makeEllipse({ x: 8, y: 2, w: 8, h: 8 })
    const shoulders = makeRect({ x: 4, y: 16, w: 16, h: 6 })
    const out = bridge([head, shoulders])!
    expect(out.contours).toHaveLength(1)
    const b = boundsOf([out])!
    expect(b.x).toBeCloseTo(4)
    expect(b.y).toBeCloseTo(2)
    expect(b.w).toBeCloseTo(16)
    expect(b.h).toBeCloseTo(20)
    // Head curves and shoulder corners stay, without a pile of extra points.
    expect(out.contours[0].nodes.length).toBeLessThanOrEqual(12)
    // The gap at the neck is now filled.
    expect(shapeD(out)).not.toBe('')
  })

  it('gives up when one shape hides the other', () => {
    expect(bridge([makeRect({ x: 0, y: 0, w: 20, h: 20 }), makeRect({ x: 5, y: 5, w: 4, h: 4 })])).toBeNull()
  })
})

describe('live combinations', () => {
  const outer = makeRect({ x: 2, y: 2, w: 12, h: 12 })
  const hole = makeRect({ x: 6, y: 6, w: 4, h: 4 })

  it('keeps the pieces alongside the result', () => {
    const live = makeLive([outer, hole], 'subtract')!
    expect(live.contours).toHaveLength(2)
    expect(live.bool?.children.map((c) => c.id)).toEqual([outer.id, hole.id])
  })

  it('works the result out again when a piece moves', () => {
    const live = makeLive([outer, hole], 'subtract')!
    const moved = mapPoints(hole, (p) => ({ x: p.x + 2, y: p.y - 2 }))
    const [again] = relive(live, [outer, moved])
    expect(boundsOf([{ ...again, contours: [again.contours[1]] }])).toEqual({ x: 8, y: 4, w: 4, h: 4 })
  })

  it('keeps an empty result so moving back restores it', () => {
    const live = makeLive([outer, hole], 'intersect')!
    const away = mapPoints(hole, (p) => ({ x: p.x + 20, y: p.y }))
    const [empty] = relive(live, [outer, away])
    expect(empty.contours).toEqual([])
    expect(relive(empty, [outer, hole])[0].contours).toHaveLength(1)
  })

  it('moves the pieces with the result and unwraps when one piece is left', () => {
    const live = makeLive([outer, hole], 'subtract')!
    const shifted = mapPoints(live, (p) => ({ x: p.x + 1, y: p.y }))
    expect(boundsOf(shifted.bool!.children)!.x).toBe(3)
    expect(relive(live, [outer])).toEqual([outer])
    expect(relive(live, [])).toEqual([])
  })

  it('switches operation and flattens to a plain path', () => {
    const live = makeLive([outer, hole], 'subtract')!
    expect(relive(live, live.bool!.children, 'unite')[0].contours).toHaveLength(1)
    expect(flatten(live).bool).toBeUndefined()
  })
})
