import { describe, expect, it } from 'vitest'
import { hollow, makeLive, mirrorHalf, relive } from './core/boolean'
import { axisSym, boundsOf, inPolygon, makeEllipse, makeLine, makeRect, scaleAbout } from './core/geometry'
import { fmtBytes } from './Home'
import { makeShape } from './core/shapes'

const box = (s: Parameters<typeof boundsOf>[0][number]) => {
  const b = boundsOf([s])!
  return [b.x, b.y, b.w, b.h].map((n) => Math.round(n * 100) / 100)
}

describe('new shapes', () => {
  it('start filled with no stroke when closed', () => {
    for (const s of [makeRect({ x: 2, y: 2, w: 8, h: 8 }), makeEllipse({ x: 2, y: 2, w: 8, h: 8 }), makeShape('star', { points: 5, inner: 0.5 }, { x: 2, y: 2, w: 10, h: 10 })]) {
      expect(s.fill).toBe(true)
      expect(s.stroke).toBe(false)
    }
  })

  it('stay stroked when open, since a line has no inside', () => {
    const l = makeLine({ x: 1, y: 1 }, { x: 9, y: 9 })
    expect(l.fill).toBe(false)
    expect(l.stroke).toBe(true)
  })
})

describe('mirroring only part of a shape', () => {
  // An L: a tall bar on the left with a foot to the right at the bottom.
  const L = { ...makeRect({ x: 2, y: 2, w: 4, h: 12 }), id: 'l' }
  const foot = makeRect({ x: 2, y: 10, w: 10, h: 4 })
  const shape = makeLive([L, foot], 'unite')!

  it('mirrors the whole shape without a band', () => {
    const out = mirrorHalf(shape, axisSym('x', 8), 'low')!
    expect(box(out)).toEqual([2, 2, 12, 12])
  })

  it('leaves everything outside the band as it was', () => {
    // Mirror left onto right only for the top half: the bar's top grows a twin on the right,
    // but the foot at the bottom, which only reaches x = 12, is untouched.
    const out = mirrorHalf(shape, axisSym('x', 8), 'low', [2, 8])!
    expect(box(out)).toEqual([2, 2, 12, 12])
    const bottom = out.contours.flatMap((c) => c.nodes).filter((n) => n.y > 9)
    expect(Math.max(...bottom.map((n) => n.x))).toBeCloseTo(12)
  })
})

describe('cut with gap', () => {
  const base = makeRect({ x: 0, y: 0, w: 16, h: 16 })
  const dot = makeEllipse({ x: 10, y: 10, w: 4, h: 4 })

  it('keeps the top shape in a hole one gap bigger than it', () => {
    const made = makeLive([base, dot], 'subtract', undefined, 1)!
    expect(made.bool!.gap).toBe(1)
    expect(made.fill).toBe(true)
    // Outer edge, the hole round the dot, and the dot itself.
    expect(made.contours).toHaveLength(3)
  })

  it('stays a gap cut when its pieces are worked out again', () => {
    const made = makeLive([base, dot], 'subtract', undefined, 1)!
    const [again] = relive(made, made.bool!.children)
    expect(again.bool!.gap).toBe(1)
    const [plain] = relive(made, made.bool!.children, 'subtract', 0, 0)
    expect(plain.bool!.gap).toBeUndefined()
    expect(plain.contours).toHaveLength(2)
  })
})

describe('hollow', () => {
  it('turns a filled square into a ring that wide', () => {
    const ring = hollow(makeRect({ x: 2, y: 2, w: 12, h: 12 }), 2)!
    expect(ring.contours).toHaveLength(2)
    expect(box(ring)).toEqual([2, 2, 12, 12])
  })
})

describe('scale', () => {
  it('scales around a point, radii included', () => {
    const s = scaleAbout(makeRect({ x: 4, y: 4, w: 8, h: 8 }, 2), 0.5, { x: 8, y: 8 })
    expect(box(s)).toEqual([6, 6, 4, 4])
    expect(s.contours[0].nodes[0].r).toBe(1)
  })
})

describe('lasso', () => {
  const tri = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }]
  it('finds points inside the drawn shape', () => {
    expect(inPolygon({ x: 2, y: 2 }, tri)).toBe(true)
    expect(inPolygon({ x: 8, y: 8 }, tri)).toBe(false)
  })
})

describe('file sizes', () => {
  it('read in bytes, then kilobytes', () => {
    expect(fmtBytes(812)).toBe('812 B')
    expect(fmtBytes(1536)).toBe('1.5 KB')
    expect(fmtBytes(20 * 1024)).toBe('20 KB')
    expect(fmtBytes(3 * 1024 * 1024)).toBe('3.0 MB')
  })
})
