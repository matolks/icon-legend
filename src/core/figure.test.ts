import { describe, expect, it } from 'vitest'
import { makeFigure, POSES } from './figure'
import { boundsOf, shapeD } from './geometry'
import { buildFromSpec } from './ops'

const box24 = { x: 2, y: 2, w: 20, h: 20 }

describe('figure', () => {
  it('draws each pose as one filled shape inside its box', () => {
    for (const pose of Object.values(POSES)) {
      const s = makeFigure(pose, box24)
      expect(s.fill).toBe(true)
      expect(s.stroke).toBe(false)
      const b = boundsOf([s])!
      expect(b.x).toBeGreaterThanOrEqual(1.99)
      expect(b.y).toBeGreaterThanOrEqual(1.99)
      expect(b.x + b.w).toBeLessThanOrEqual(22.01)
      expect(b.y + b.h).toBeLessThanOrEqual(22.01)
      // Fills the box along at least one side.
      expect(Math.max(b.w, b.h)).toBeGreaterThan(19.9)
    }
  })

  it('keeps the head apart from the body when standing', () => {
    const s = makeFigure(POSES.stand, box24)
    expect(s.contours.length).toBeGreaterThanOrEqual(2)
  })

  it('gives walk and run different outlines', () => {
    expect(shapeD(makeFigure(POSES.walk, box24))).not.toBe(shapeD(makeFigure(POSES.run, box24)))
  })

  it('works at 16 px too', () => {
    const s = makeFigure(POSES.run, { x: 1, y: 1, w: 14, h: 14 })
    const b = boundsOf([s])!
    expect(b.y + b.h).toBeLessThanOrEqual(15.01)
    expect(s.contours.length).toBeGreaterThan(0)
  })

  it('builds from an op spec, by name or by angles, and can face left', () => {
    const run = buildFromSpec({ kind: 'figure', pose: 'run', x: 2, y: 2, w: 20, h: 20 })
    const left = buildFromSpec({ kind: 'figure', pose: 'run', x: 2, y: 2, w: 20, h: 20, facing: 'left' })
    expect(shapeD(left)).not.toBe(shapeD(run))
    const waving = buildFromSpec({ kind: 'figure', pose: { armNear: [170, 0] }, x: 2, y: 2, w: 20, h: 20 })
    expect(boundsOf([waving])!.h).toBeGreaterThan(19)
    expect(() => buildFromSpec({ kind: 'figure', pose: 'dance' as 'run', x: 0, y: 0, w: 4, h: 4 })).toThrow(/stand/)
  })
})
