import { describe, expect, it } from 'vitest'
import { makeFigure, makeStick, POSES } from './figure'
import { pieces } from './filled'
import { applyOps } from './ops'
import { boundsOf, shapeD } from './geometry'
import { buildFromSpec } from './ops'

const box24 = { x: 2, y: 2, w: 20, h: 20 }

describe('figure', () => {
  it('draws each pose as one filled shape inside its box', { timeout: 30000 }, () => {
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

  it('draws stick figures as lines with a head about a quarter of the height', () => {
    for (const pose of ['stand', 'walk', 'push'] as const) {
      const s = makeStick(POSES[pose], box24)
      expect(s.fill).toBe(false)
      expect(s.stroke).toBe(true)
      const b = boundsOf([s])!
      // The head is the closed contour; its height against the whole figure's.
      const head = s.contours.find((c) => c.closed)!
      const hb = boundsOf([{ ...s, contours: [head] }])!
      expect(hb.h / b.h).toBeGreaterThan(0.2)
      expect(hb.h / b.h).toBeLessThan(0.32)
    }
    expect(buildFromSpec({ kind: 'figure', pose: 'run', style: 'stick', x: 2, y: 2, w: 20, h: 20 }).stroke).toBe(true)
  })

  it('cuts the far limbs apart from the body, so a pushing figure reads', { timeout: 20000 }, () => {
    // Head, body with near limbs, and the far arm and leg each stand apart.
    const s = makeFigure(POSES.push, box24)
    expect(pieces([s], 24, 2)).toBeGreaterThanOrEqual(3)
  })

  it('separate keeps a gap round the front part, cut out of the back one', () => {
    const back = buildFromSpec({ kind: 'rect', x: 4, y: 4, w: 10, h: 10, id: 'boulder' } as never)
    const front = buildFromSpec({ kind: 'rect', x: 10, y: 10, w: 8, h: 8, id: 'arm' } as never)
    back.id = 'boulder'
    front.id = 'arm'
    expect(pieces([back, front], 24, 2)).toBe(1)
    const r = applyOps([back, front], [{ op: 'separate', ids: ['boulder', 'arm'], gap: 1 }], 24)
    expect(r.errors).toEqual([])
    expect(r.shapes).toHaveLength(2)
    expect(pieces(r.shapes, 24, 2)).toBe(2)
  })
})
