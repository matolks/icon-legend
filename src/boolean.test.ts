import { describe, expect, it } from 'vitest'
import { bridge, combine, flatten, makeLive, mirrorHalf, outlineStroke, relive, repeatSlice, simplifyContour } from './boolean'
import { axisSym, boundsOf, contourD, makeEllipse, makeLine, makeRect, mapPoints, sampleShape, shapeD } from './geometry'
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

describe('cutting several shapes out of one', () => {
  const circle = makeEllipse({ x: 1, y: 1, w: 14, h: 14 })
  const a = makeRect({ x: 3, y: 6, w: 3, h: 3 })
  const b = makeRect({ x: 10, y: 6, w: 3, h: 3 })

  it('adds the second cut-out as another piece instead of nesting', () => {
    const first = makeLive([circle, a], 'subtract')!
    const second = makeLive([first, b], 'subtract')!
    expect(second.bool!.children.map((c) => c.id)).toEqual([circle.id, a.id, b.id])
    expect(second.contours).toHaveLength(3) // the circle with two holes
  })

  it('gives the same result as cutting both at once', () => {
    const nested = makeLive([makeLive([circle, a], 'subtract')!, b], 'subtract')!
    const flat = makeLive([circle, a, b], 'subtract')!
    expect(shapeD(nested)).toBe(shapeD(flat))
  })

  it('keeps each piece movable afterwards', () => {
    const live = makeLive([makeLive([circle, a], 'exclude')!, b], 'exclude')!
    const moved = live.bool!.children.map((c) => (c.id === a.id ? mapPoints(c, (p) => ({ x: p.x, y: p.y + 2 })) : c))
    const [again] = relive(live, moved)
    expect(again.bool!.children).toHaveLength(3)
    expect(again.contours).toHaveLength(3)
  })

  it('only unpacks a cut-out when it is the base', () => {
    const inner = makeLive([makeRect({ x: 4, y: 4, w: 8, h: 8 }), a], 'subtract')!
    const outer = makeLive([circle, inner], 'subtract')! // cutting a cut-out out of the circle
    expect(outer.bool!.children).toHaveLength(2)
  })

  it('unpacks combinations nested before this change when they are redone', () => {
    const first = makeLive([circle, a], 'subtract')!
    const old = { ...first, id: 'old', bool: { op: 'subtract' as const, children: [first, b] } }
    expect(relive(old, old.bool.children)[0].bool!.children).toHaveLength(3)
  })
})

describe('combining filled open paths', () => {
  // A pencil: a rectangle with its right side removed, plus a triangle tip on that side.
  const body = { id: 'body', fill: true, stroke: false, contours: [{ closed: false, nodes: [[10, 5], [2, 5], [2, 11], [10, 11]].map(([x, y]) => ({ x, y, r: 0 })) }] }
  const tip = { id: 'tip', fill: true, stroke: false, contours: [{ closed: true, nodes: [[10, 5], [14, 8], [10, 11]].map(([x, y]) => ({ x, y, r: 0 })) }] }

  it('merges a filled open body and its tip into one seamless outline', () => {
    const merged = combine([body, tip], 'unite')!
    expect(merged.contours).toHaveLength(1)
    expect(merged.contours[0].closed).toBe(true)
    expect(boundsOf([merged])).toEqual({ x: 2, y: 5, w: 12, h: 6 })
    // The join line between them is gone: no point sits partway up the shared edge.
    expect(merged.contours[0].nodes.some((n) => n.x === 10 && n.y > 5 && n.y < 11)).toBe(false)
  })

  it('can then have a shape cut out of it', () => {
    const merged = combine([body, tip], 'unite')!
    const cut = combine([merged, makeRect({ x: 4, y: 7, w: 3, h: 2 })], 'subtract')!
    expect(cut.contours).toHaveLength(2)
  })
})

describe('outline stroke', () => {
  const box = (s: Parameters<typeof boundsOf>[0][number]) => {
    const b = boundsOf([s])!
    return [b.x, b.y, b.w, b.h].map((v) => Math.round(v * 100) / 100)
  }

  it('turns a filled, stroked square into one solid shape the size of its ink', () => {
    const sq = { ...makeRect({ x: 2, y: 2, w: 12, h: 12 }), fill: true, stroke: true }
    const out = outlineStroke(sq, 2)!
    expect(out.stroke).toBe(false)
    expect(out.fill).toBe(true)
    expect(out.contours).toHaveLength(1)
    expect(box(out)).toEqual([1, 1, 14, 14])
  })

  it('keeps an unfilled outline as a ring', () => {
    const ring = outlineStroke({ ...makeRect({ x: 2, y: 2, w: 12, h: 12 }), fill: false, stroke: true }, 2)!
    expect(ring.contours).toHaveLength(2)
    expect(box(ring)).toEqual([1, 1, 14, 14])
  })

  it('gives a line round ends', () => {
    const out = outlineStroke(makeLine({ x: 2, y: 8 }, { x: 14, y: 8 }), 2)!
    expect(box(out)).toEqual([1, 7, 14, 2])
  })

  it('lets a cut take out exactly the ink it covers, edge included', () => {
    const pencil = { ...makeRect({ x: 2, y: 5, w: 12, h: 6 }), fill: true, stroke: true }
    const solid = outlineStroke(pencil, 1.5)! // ink now 1.25 … 14.75 across
    const cut = combine([solid, makeRect({ x: 0, y: 7, w: 3, h: 2 })], 'subtract')!
    // The notch goes right through the old stroke: nothing is left of the edge inside x < 3.
    const left = cut.contours.flatMap((c) => c.nodes).filter((n) => n.y > 7 && n.y < 9)
    expect(left.every((n) => n.x >= 3 - 1e-6)).toBe(true)
  })
})

describe('outline stroke around curves', () => {
  const area = (pts: { x: number; y: number }[]) =>
    Math.abs(pts.reduce((a, p, i) => { const q = pts[(i + 1) % pts.length]; return a + p.x * q.y - q.x * p.y }, 0) / 2)
  const solidArea = (s: ReturnType<typeof outlineStroke>) => area(sampleShape({ ...s!, contours: [s!.contours[0]] }, 24))

  it('leaves no gaps round rounded corners', () => {
    const sq = { ...makeRect({ x: 1, y: 1, w: 14, h: 14 }, 3), fill: true, stroke: true }
    const out = outlineStroke(sq, 2)!
    expect(out.contours).toHaveLength(1)
    // Grown by 1 all round: a 16 × 16 square with radius 4 corners.
    expect(solidArea(out)).toBeCloseTo(16 * 16 - (4 - Math.PI) * 16, 0)
  })

  it('leaves no gaps round a circle', () => {
    const out = outlineStroke({ ...makeEllipse({ x: 2, y: 2, w: 12, h: 12 }), fill: true, stroke: true }, 2)!
    expect(solidArea(out)).toBeCloseTo(Math.PI * 7 * 7, 0)
  })
})

describe('cut line', () => {
  const base = { ...makeRect({ x: 1, y: 1, w: 14, h: 14 }), fill: true, stroke: false }
  const circle = makeEllipse({ x: 4, y: 4, w: 8, h: 8 }) // stroke only

  it('cuts a ring along the circle outline, leaving its inside', () => {
    const cut = makeLive([base, circle], 'subtract', 1)!
    expect(cut.bool!.line).toBe(1)
    // The square, the ring's outer edge (a hole) and the island left inside it.
    expect(cut.contours).toHaveLength(3)
    const island = cut.contours.map((c) => boundsOf([{ ...cut, contours: [c] }])!).find((b) => b.w < 8)!
    expect(island.w).toBeCloseTo(7, 1) // 8 across, less half the 1-wide line on each side
  })

  it('stays a line cut when the circle moves, and can switch back to a full cut', () => {
    const cut = makeLive([base, circle], 'subtract', 1)!
    const moved = cut.bool!.children.map((c) => (c.id === circle.id ? mapPoints(c, (p) => ({ x: p.x + 1, y: p.y })) : c))
    const [again] = relive(cut, moved)
    expect(again.bool!.line).toBe(1)
    expect(again.contours).toHaveLength(3)
    const [full] = relive(cut, cut.bool!.children, 'subtract', 0)
    expect(full.bool!.line).toBeUndefined()
    expect(full.contours).toHaveLength(2) // a plain round hole
  })
})

describe('merge as drawn', () => {
  const block = { ...makeRect({ x: 8, y: 8, w: 6, h: 6 }), fill: true, stroke: false }
  const ring = { ...makeEllipse({ x: 2, y: 2, w: 8, h: 8 }), fill: false, stroke: true } // stroke only
  const dot = { ...makeEllipse({ x: 5, y: 5, w: 2, h: 2 }), fill: true, stroke: false } // inside the ring

  it('keeps a stroked circle a ring instead of filling it', () => {
    const plain = makeLive([block, ring], 'unite')!
    expect(plain.contours).toHaveLength(1) // one solid outline: the circle filled in
    const drawn = makeLive([block, ring], 'unite', 1)!
    expect(drawn.fill).toBe(true)
    expect(drawn.stroke).toBe(false)
    expect(drawn.contours).toHaveLength(2) // outer edge and the ring's hole
  })

  it('keeps a shape sitting inside a stroked one', () => {
    const drawn = makeLive([ring, dot], 'unite', 1)!
    expect(drawn.contours).toHaveLength(3) // ring outside, ring inside, the dot
  })

  it('merges open lines by their ink, and stays as drawn when pieces move', () => {
    const a = makeLine({ x: 2, y: 8 }, { x: 14, y: 8 })
    const b = makeLine({ x: 8, y: 2 }, { x: 8, y: 14 })
    const plus = makeLive([a, b], 'unite', 2)!
    expect(plus.contours).toHaveLength(1)
    expect(boundsOf([plus])!.w).toBeCloseTo(14, 1) // 12 long plus round caps of 1
    const moved = plus.bool!.children.map((c) => (c.id === b.id ? mapPoints(c, (p) => ({ x: p.x + 1, y: p.y })) : c))
    const [again] = relive(plus, moved)
    expect(again.bool!.line).toBe(2)
    expect(again.fill).toBe(true)
  })
})

describe('mirror a half', () => {
  // A house drawn around the canvas middle (x 8), with its right side edited out of true.
  const edited = {
    id: 'h',
    fill: false,
    stroke: true,
    contours: [{ closed: true, nodes: [[8, 2], [15, 7], [13, 14], [2, 14], [2, 8]].map(([x, y]) => ({ x, y, r: 0 })) }],
  }

  it('copies the edited right half onto the left, without shifting it', () => {
    const out = mirrorHalf(edited, axisSym('x', 8), 'high')!
    const b = boundsOf([out])!
    expect(b.x).toBeCloseTo(1)
    expect(b.x + b.w).toBeCloseTo(15) // the right side stays exactly where it was
    const pts = out.contours[0].nodes.map((n) => `${n.x},${n.y}`)
    expect(pts).toEqual(expect.arrayContaining(['8,2', '15,7', '13,14', '3,14', '1,7']))
    expect(out.contours).toHaveLength(1)
  })

  it('copies the left half onto the right', () => {
    const out = mirrorHalf(edited, axisSym('x', 8), 'low')!
    const pts = out.contours[0].nodes.map((n) => `${n.x},${n.y}`)
    expect(pts).toEqual(expect.arrayContaining(['8,2', '14,8', '14,14', '2,14', '2,8']))
  })

  it('leaves open lines to the point-by-point fallback', () => {
    const line = { id: 'l', fill: false, stroke: true, contours: [{ closed: false, nodes: [{ x: 2, y: 2, r: 0 }, { x: 14, y: 4, r: 0 }] }] }
    expect(mirrorHalf(line, axisSym('x', 8), 'low')).toBeNull()
  })
})

describe('mirroring across slanted lines and repeating slices', () => {
  it('copies the top-left half across a 45° line', () => {
    // A square with one corner pushed out on the bottom-right side of the diagonal.
    const sq = { ...makeRect({ x: 4, y: 4, w: 8, h: 8 }), fill: true }
    const pushed = { ...sq, contours: [{ ...sq.contours[0], nodes: sq.contours[0].nodes.map((n) => (n.x === 12 && n.y === 12 ? { ...n, x: 14, y: 14 } : n)) }] }
    // The other diagonal runs through the pushed corner, so the top-right half keeps it as a kite.
    const across = boundsOf([mirrorHalf(pushed, { kind: 'mirror', x: 8, y: 8, angle: 135 }, 'high')!])!
    expect(across).toEqual({ x: 4, y: 4, w: 10, h: 10 })
    const b = boundsOf([mirrorHalf(pushed, { kind: 'mirror', x: 8, y: 8, angle: 45 }, 'low')!])!
    // The top-left half of the square is untouched, so its mirror is the square again.
    expect(b.x).toBeCloseTo(4)
    expect(b.x + b.w).toBeCloseTo(12)
  })

  it('repeats the top slice all the way round', () => {
    const r = { ...makeRect({ x: 6, y: 1, w: 4, h: 7 }), fill: true } // one arm, pointing up from (8, 8)
    const out = repeatSlice(r, { kind: 'turn', x: 8, y: 8, n: 4 })!
    const b = boundsOf([out])!
    expect(b.x).toBeCloseTo(1)
    expect(b.y).toBeCloseTo(1)
    expect(b.w).toBeCloseTo(14)
    expect(b.h).toBeCloseTo(14)
  })
})
