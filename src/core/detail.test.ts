import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { pieces } from './filled'
import { boundsOf, makeRect, makeEllipse } from './geometry'
import { applyOps } from './ops'
import { rasterize } from './render'
import { svgToShapes } from './svgImport'

const box = () => ({ ...makeRect({ x: 4, y: 6, w: 16, h: 8 }), id: 'box', fill: true, stroke: false })
const dot = () => ({ ...makeEllipse({ x: 10, y: 8, w: 4, h: 4 }), id: 'dot', fill: true, stroke: false })
const inkAt = (shapes: ReturnType<typeof box>[], x: number, y: number, size = 24, scale = 8) => {
  const r = rasterize(shapes, size, 0, scale)
  return r.ink[Math.round(y * scale) * r.w + Math.round(x * scale)] > 127
}

describe('detail ops', () => {
  it('makes one edge wavy and leaves the others', () => {
    const r = applyOps([box()], [{ op: 'wave', ids: ['box'], side: 'top', waves: 3, depth: 0.6 }], 24)
    expect(r.errors).toEqual([])
    const b = boundsOf(r.shapes)!
    expect(b.y).toBeLessThan(6 - 0.3)
    expect(b.y + b.h).toBeCloseTo(14, 1)
    expect(b.x).toBeCloseTo(4, 1)
    expect(r.shapes[0].contours[0].nodes.length).toBeGreaterThan(8)
  })

  it('says so when there is no such edge', () => {
    const line = { ...box(), contours: [{ closed: false, nodes: [{ x: 2, y: 2, r: 0 }, { x: 2, y: 2, r: 0 }] }] }
    const r = applyOps([line], [{ op: 'wave', ids: ['box'], side: 'top' }], 24)
    expect(r.errors.length).toBe(1)
  })

  it('grows and shrinks a shape by a set amount', () => {
    const grown = applyOps([box()], [{ op: 'offset', ids: ['box'], by: 1 }], 24)
    expect(grown.errors).toEqual([])
    const g = boundsOf(grown.shapes)!
    expect(g.w).toBeCloseTo(18, 1)
    expect(g.h).toBeCloseTo(10, 1)
    const shrunk = applyOps([box()], [{ op: 'offset', ids: ['box'], by: -1 }], 24)
    const k = boundsOf(shrunk.shapes)!
    expect(k.w).toBeCloseTo(14, 1)
    expect(k.h).toBeCloseTo(6, 1)
  })

  it('cuts one shape out of another with a gap, and drops the cutter', () => {
    const r = applyOps([box(), dot()], [{ op: 'knockout', ids: ['box', 'dot'], gap: 1 }], 24)
    expect(r.errors).toEqual([])
    expect(r.shapes.map((s) => s.id)).toEqual(['box'])
    expect(inkAt(r.shapes, 12, 10)).toBe(false)
    expect(inkAt(r.shapes, 18, 10)).toBe(true)
    const kept = applyOps([box(), dot()], [{ op: 'knockout', ids: ['box', 'dot'], gap: 1, keep: true }], 24)
    expect(kept.shapes.map((s) => s.id)).toEqual(['box', 'dot'])
    // The dot sits in its hole with a ring of empty space around it.
    expect(inkAt(kept.shapes, 12, 10)).toBe(true)
    expect(inkAt(kept.shapes, 14.5, 10)).toBe(false)
  })

  it('names a part, and the name survives other ops', () => {
    const r = applyOps([box()], [{ op: 'label', ids: ['box'], label: 'Top Bun ' }, { op: 'move', ids: ['box'], dx: 1, dy: 0 }], 24)
    expect(r.errors).toEqual([])
    expect(r.shapes[0].label).toBe('Top Bun')
  })

  it('waves the middle layer of lunch-16 without closing its gaps', () => {
    const lunch = svgToShapes(readFileSync('src/core/fixtures/lunch-16.svg', 'utf8'), 16).map((s, i) => ({ ...s, id: `p${i + 1}` }))
    expect(pieces(lunch, 16, 0.75)).toBe(3)
    const r = applyOps(lunch, [{ op: 'wave', ids: ['p3'], side: 'bottom', waves: 4, depth: 0.15 }], 16)
    expect(r.errors).toEqual([])
    expect(pieces(r.shapes, 16, 0.75)).toBe(3)
  })
})
