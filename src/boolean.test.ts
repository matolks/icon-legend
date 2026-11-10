import { describe, expect, it } from 'vitest'
import { combine, simplifyContour } from './boolean'
import { boundsOf, contourD, makeEllipse, makeRect, shapeD } from './geometry'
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
