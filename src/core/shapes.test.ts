import { describe, expect, it } from 'vitest'
import { boundsOf, flipShapes, makeRect, mapPoints, pivotFor, rotateShapes } from './geometry'
import { scaleShapes } from './model'
import { makeShape, PRESETS, regenerate, scaleTurned, syncGen, turnedFrame } from './shapes'

const frame = { x: 2, y: 3, w: 12, h: 10 }
const close = (a: { x: number; y: number; w: number; h: number }, b: typeof a) =>
  (['x', 'y', 'w', 'h'] as const).forEach((k) => expect(a[k]).toBeCloseTo(b[k], 2))

describe('parametric shapes', () => {
  it('fills the box it is drawn in, for every preset', () => {
    for (const p of PRESETS.filter((x) => x.type !== 'moon')) close(boundsOf([makeShape(p.type, p.v, frame)])!, frame)
  })

  it('draws a moon as a slice of the circle in its box, from crescent to gibbous', () => {
    const square = { x: 2, y: 2, w: 12, h: 12 }
    const width = (phase: number) => boundsOf([makeShape('moon', { phase }, square)])!.w
    expect(width(0)).toBeCloseTo(6, 2) // half moon
    expect(width(0.5)).toBeCloseTo(9, 2) // gibbous: centre + half the radius
    expect(width(-0.5)).toBeCloseTo(6, 2) // crescent: the outer edge still reaches the middle
    const b = boundsOf([makeShape('moon', { phase: 0.5 }, square)])!
    expect(b.x).toBeCloseTo(2, 3)
    expect(b.h).toBeCloseTo(12, 3)
    // Rotating it 180° keeps it adjustable: that's the waxing moon.
    const [turned] = rotateShapes([makeShape('moon', { phase: 0.5 }, square)], { x: 8, y: 8 }, 180)
    expect(syncGen(turned).gen?.angle).toBe(180)
  })

  it('stays adjustable after a move, a resize and a rotation', () => {
    const s = makeShape('star', { points: 5, inner: 0.4 }, frame)
    const moved = syncGen(mapPoints(s, (p) => ({ x: p.x + 1.5, y: p.y - 2 })))
    expect(moved.gen?.frame).toEqual({ x: 3.5, y: 1, w: 12, h: 10 })
    const resized = syncGen(mapPoints(moved, (p) => ({ x: 3.5 + (p.x - 3.5) * 0.5, y: 1 + (p.y - 1) * 2 })))
    expect(resized.gen?.frame).toEqual({ x: 3.5, y: 1, w: 6, h: 20 })
    const [turned] = rotateShapes([resized], { x: 8, y: 8 }, 30)
    expect(syncGen(turned).gen?.angle).toBe(30)
    expect(syncGen(scaleShapes([s], 1.5)[0]).gen).toBeDefined()
  })

  it('keeps its rotation and corner radius when a setting changes', () => {
    const s = makeShape('polygon', { sides: 6 }, frame)
    const rounded = { ...s, contours: s.contours.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...n, r: 1 })) })) }
    const [turned] = rotateShapes([rounded], { x: 8, y: 8 }, 45)
    const five = regenerate(turned, { sides: 5 })
    expect(five.contours[0].nodes).toHaveLength(5)
    expect(five.gen?.angle).toBe(45)
    expect(five.contours[0].nodes.every((n) => n.r === 1)).toBe(true)
  })

  it('becomes a plain path once its points are edited or it is flipped', () => {
    const s = makeShape('heart', { cleft: 0.5, point: 0.6 }, frame)
    const nudged = { ...s, contours: [{ ...s.contours[0], nodes: s.contours[0].nodes.map((n, i) => (i === 0 ? { ...n, y: n.y + 1 } : n)) }] }
    expect(syncGen(nudged).gen).toBeUndefined()
    const sparkle = makeShape('sparkle', { points: 4, pinch: 0.75 }, frame)
    expect(syncGen(flipShapes([sparkle], { x: 8, y: 8 }, 'y')[0]).gen).toBeUndefined()
  })
})

describe('resizing a turned shape', () => {
  const upright = (s: { contours: { nodes: { x: number; y: number }[] }[] }) =>
    s.contours[0].nodes.every((n, i, all) => {
      const m = all[(i + 1) % all.length]
      return Math.abs(n.x - m.x) < 1e-3 || Math.abs(n.y - m.y) < 1e-3
    })

  it('shrinks along its own width and straightens back square', () => {
    const rect = makeRect({ x: 4, y: 6, w: 8, h: 4 })
    const [turned] = rotateShapes([rect], pivotFor([rect]), 45)
    const t = turnedFrame(turned)!
    expect(t.box.w).toBeCloseTo(8, 3)
    expect(t.box.h).toBeCloseTo(4, 3)
    // Drag the right-hand handle in: half as wide, anchored on the left side.
    const narrow = scaleTurned(turned, t, 0.5, 1, { x: t.box.x, y: t.box.y })
    expect(turnedFrame(narrow)!.box.w).toBeCloseTo(4, 3)
    expect(turnedFrame(narrow)!.box.h).toBeCloseTo(4, 3)
    const [straight] = rotateShapes([narrow], pivotFor([narrow]), -45)
    expect(upright(straight)).toBe(true)
    const b = boundsOf([straight])!
    expect(b.w).toBeCloseTo(4, 3)
    expect(b.h).toBeCloseTo(4, 3)
  })

  it('keeps an adjustable shape adjustable', () => {
    const star = makeShape('star', { points: 5, inner: 0.4 }, { x: 2, y: 2, w: 12, h: 12 })
    const [turned] = rotateShapes([star], pivotFor([star]), 30)
    const t = turnedFrame(turned)!
    const wide = syncGen(scaleTurned(turned, t, 1, 0.5, { x: t.box.x + t.box.w / 2, y: t.box.y + t.box.h / 2 }))
    expect(wide.gen).toBeDefined()
    expect(wide.gen!.frame.h).toBeCloseTo(6, 3)
    expect(wide.gen!.angle).toBe(30)
  })

  it('treats quarter turns as upright', () => {
    const rect = makeRect({ x: 4, y: 6, w: 8, h: 4 })
    expect(turnedFrame(rotateShapes([rect], pivotFor([rect]), 90)[0])).toBeNull()
  })
})
