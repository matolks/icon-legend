import { describe, expect, it } from 'vitest'
import { checkShapes } from './checks'
import { boundsOf, makeRect } from './geometry'
import { applyOps, buildFromSpec, describeShapes, type Op } from './ops'
import { textGrid } from './render'

const base = () => [{ ...makeRect({ x: 2, y: 2, w: 12, h: 12 }), id: 'box' }]

describe('edit ops', () => {
  it('adds shapes by spec, with ids later ops can use', () => {
    const ops: Op[] = [
      { op: 'add', shape: { kind: 'circle', cx: 8, cy: 8, r: 3, id: 'dot' } },
      { op: 'combine', ids: ['box', 'dot'], how: 'subtract', id: 'ring' },
    ]
    const r = applyOps(base(), ops, 16)
    expect(r.errors).toEqual([])
    expect(r.shapes.map((s) => s.id)).toEqual(['ring'])
    expect(r.shapes[0].contours).toHaveLength(2)
  })

  it('moves, fits and snaps', () => {
    const r = applyOps(base(), [{ op: 'move', ids: ['box'], dx: 1, dy: 0.5 }], 16)
    expect(boundsOf(r.shapes)).toEqual({ x: 3, y: 2.5, w: 12, h: 12 })
    const f = applyOps(base(), [{ op: 'fit', ids: ['box'], box: { x: 4, y: 4, w: 8, h: 6 } }], 16)
    expect(boundsOf(f.shapes)).toEqual({ x: 4, y: 4, w: 8, h: 6 })
    const s = applyOps(base(), [{ op: 'move', ids: ['box'], dx: 0.3, dy: 0 }, { op: 'snap', step: 0.5 }], 16)
    expect(boundsOf(s.shapes)!.x).toBe(2.5)
  })

  it('reports a bad op and keeps going', () => {
    const r = applyOps(base(), [{ op: 'move', ids: ['nope'], dx: 1, dy: 1 }, { op: 'paint', ids: ['box'], stroke: true }], 16)
    expect(r.errors[0]).toMatch(/op 1 \(move\): no shape with id nope/)
    expect(r.shapes[0].stroke).toBe(true)
  })

  it('stays inside a selection', () => {
    const shapes = [...base(), { ...makeRect({ x: 0, y: 0, w: 2, h: 2 }), id: 'other' }]
    const r = applyOps(shapes, [{ op: 'delete', ids: ['other'] }], 16, ['box'])
    expect(r.errors[0]).toMatch(/outside the selection/)
    expect(r.shapes).toHaveLength(2)
  })

  it('builds recipes with clamped settings and names unknown ones', () => {
    const star = buildFromSpec({ kind: 'recipe', type: 'star', params: { points: 99 }, x: 2, y: 2, w: 12, h: 12 })
    expect(star.gen!.v.points).toBe(16)
    expect(() => buildFromSpec({ kind: 'recipe', type: 'dragon', x: 0, y: 0, w: 4, h: 4 })).toThrow(/star/)
  })

  it('mirrors a copy across the middle', () => {
    const half = [{ ...makeRect({ x: 2, y: 4, w: 4, h: 8 }), id: 'l' }]
    const r = applyOps(half, [{ op: 'mirror', ids: ['l'], axis: 'x' }], 16)
    expect(boundsOf(r.shapes)).toEqual({ x: 2, y: 4, w: 12, h: 8 })
  })

  it('describes shapes for a model', () => {
    const [d] = describeShapes(base())
    expect(d).toMatchObject({ id: 'box', kind: 'closed path', box: { x: 2, y: 2, w: 12, h: 12 }, fill: true })
    expect(d.d.startsWith('M')).toBe(true)
  })
})

describe('checks', () => {
  it('flags ink off the canvas, soft edges and empty icons', () => {
    expect(checkShapes([], 16, 1)[0].message).toMatch(/empty/)
    const off = checkShapes([{ ...makeRect({ x: -1, y: 2, w: 4, h: 4 }), id: 'a' }], 16, 1)
    expect(off.some((f) => f.level === 'error' && f.ids?.includes('a'))).toBe(true)
    const soft = checkShapes([{ ...makeRect({ x: 2.3, y: 2, w: 4, h: 4 }), id: 'b' }], 16, 1)
    expect(soft.some((f) => /soft/.test(f.message))).toBe(true)
    expect(checkShapes(base(), 16, 1)).toEqual([])
  })
})

describe('render', () => {
  it('draws a filled square as solid pixels', () => {
    const g = textGrid([makeRect({ x: 4, y: 4, w: 8, h: 8 })], 16, 1).split('\n')
    expect(g[3]).toBe('................')
    expect(g[4]).toBe('....########....')
    expect(g[11]).toBe('....########....')
  })

  it('shows a half-pixel edge as soft', () => {
    const g = textGrid([makeRect({ x: 4.5, y: 4, w: 8, h: 8 })], 16, 1).split('\n')
    expect(g[5][4]).toBe('+')
  })
})
