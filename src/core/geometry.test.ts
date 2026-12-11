import { describe, expect, it } from 'vitest'
import {
  alignShapes,
  applyMirror,
  applySym,
  axisSym,
  mirrorPairs,
  reflectPt,
  sideOf,
  symCopies,
  symPairs,
  symmetrize,
  unpairedPoints,
  type Sym,
  cornerAngles,
  evenRadii,
  bakeContour,
  bendSegment,
  boundsOf,
  contourD,
  flipShapes,
  joinEnds,
  makeLine,
  makePolygon,
  makeRect,
  mapPoints,
  measureGaps,
  nearestOnShape,
  openAt,
  pivotFor,
  pivotOf,
  removeSegments,
  rotateShapes,
  skewShapes,
  starInner,
  toDiamond,
} from './geometry'
import { defaultStroke, newIcon, shapesFor, type Shape } from './model'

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

  it('gives larger sizes a heavier stroke: 1 at 16, 1.5 at 24', () => {
    expect([16, 24, 32, 48].map(defaultStroke)).toEqual([1, 1.5, 2, 3])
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

describe('removing sides', () => {
  const rhombus = () => makePolygon({ x: 0, y: 0, w: 8, h: 8 }, 4).contours[0] // top, right, bottom, left
  const pts = (c: { nodes: { x: number; y: number }[] }) => c.nodes.map((n) => [n.x, n.y])

  it('opens a closed outline where one side is removed, keeping every point', () => {
    const [open] = removeSegments(rhombus(), new Set([0])) // top → right
    expect(open.closed).toBe(false)
    expect(pts(open)).toEqual([[8, 4], [4, 8], [0, 4], [4, 0]])
  })

  it('removing two touching sides leaves a chevron', () => {
    const out = removeSegments(rhombus(), new Set([0, 1])) // the two right-hand sides
    expect(out).toHaveLength(1)
    expect(pts(out[0])).toEqual([[4, 8], [0, 4], [4, 0]])
  })

  it('removing two opposite sides leaves two separate lines', () => {
    const out = removeSegments(rhombus(), new Set([0, 2]))
    expect(out.map(pts)).toEqual([[[8, 4], [4, 8]], [[0, 4], [4, 0]]])
  })

  it('splits an open path and drops the handles of removed curves', () => {
    const line = { closed: false, nodes: [0, 1, 2, 3].map((x) => ({ x, y: 0, r: 0, in: { x: x - 0.3, y: 0 }, out: { x: x + 0.3, y: 0 } })) }
    const out = removeSegments(line, new Set([1]))
    expect(out.map(pts)).toEqual([[[0, 0], [1, 0]], [[2, 0], [3, 0]]])
    expect(out[0].nodes[1].out).toBeUndefined()
    expect(out[1].nodes[0].in).toBeUndefined()
  })

  it('opens a path at a point', () => {
    const [open] = openAt(rhombus(), 1)
    expect(pts(open)).toEqual([[8, 4], [4, 8], [0, 4], [4, 0], [8, 4]])
    expect(openAt({ closed: false, nodes: [0, 1, 2].map((x) => ({ x, y: 0, r: 0 })) }, 1).map(pts)).toEqual([[[0, 0], [1, 0]], [[1, 0], [2, 0]]])
  })
})

describe('corners', () => {
  const rhombus = makePolygon({ x: 4, y: 2, w: 8, h: 12 }, 4).contours[0] // tall: sharp top and bottom
  it('finds the angle inside each corner', () => {
    const a = cornerAngles(rhombus).map((x) => Math.round(((x ?? 0) * 180) / Math.PI))
    expect(a[0]).toBe(a[2]) // top and bottom match
    expect(a[1]).toBe(a[3])
    expect(a[0]).toBeLessThan(90)
    expect(a[0] + a[1]).toBe(180)
  })

  it('gives wide corners a bigger radius so all four look equally rounded', () => {
    const r = evenRadii(rhombus, 2)
    expect(r[1]).toBeGreaterThan(r[0])
    expect((r[0] + r[1] + r[2] + r[3]) / 4).toBeCloseTo(2, 1)
    // Equal cuts: radius / tan(angle / 2) is the same at every corner.
    const cuts = cornerAngles(rhombus).map((a, i) => r[i] / Math.tan(a! / 2))
    expect(cuts[0]).toBeCloseTo(cuts[1], 1)
  })

  it('leaves a square alone', () => {
    expect(evenRadii(makeRect({ x: 0, y: 0, w: 4, h: 4 }).contours[0], 1)).toEqual([1, 1, 1, 1])
  })
})

describe('removing a side of a rounded shape', () => {
  it('keeps the rounded corners at its ends, so the width stays the same', () => {
    const rect = makeRect({ x: 0, y: 0, w: 10, h: 10 }, 2) // corners: top-left, top-right, bottom-right, bottom-left
    const [u] = removeSegments(rect.contours[0], new Set([2])) // the bottom side
    const shape = { ...rect, contours: [u] }
    expect(u.closed).toBe(false)
    expect(boundsOf([shape])).toEqual({ x: 0, y: 0, w: 10, h: 10 })
    const ends = [u.nodes[0], u.nodes[u.nodes.length - 1]].map((n) => [n.x, n.y])
    expect(ends).toEqual([[2, 10], [8, 10]]) // the open ends sit where the curves meet the removed side
    // The top corners are untouched and still adjustable.
    expect(u.nodes.filter((n) => n.r === 2)).toHaveLength(2)
  })

  it('drops a corner whose sides are both removed instead of leaving a stray curve', () => {
    const rect = makeRect({ x: 0, y: 0, w: 10, h: 10 }, 2)
    const out = removeSegments(rect.contours[0], new Set([1, 2])) // right and bottom sides
    expect(out).toHaveLength(1)
    const shape = { ...rect, contours: out }
    // An L from the bottom-left curve, up the left side and along the top to the top-right curve.
    expect(boundsOf([shape])).toEqual({ x: 0, y: 0, w: 10, h: 10 })
    const ends = [out[0].nodes[0], out[0].nodes[out[0].nodes.length - 1]].map((n) => [n.x, n.y])
    expect(ends).toEqual([[2, 10], [10, 2]])
    // Nothing remains near the removed bottom-right corner.
    expect(out[0].nodes.some((n) => n.x > 9 && n.y > 9)).toBe(false)
  })

  it('works on a rounded rhombus with two touching sides removed', () => {
    const rh = makePolygon({ x: 0, y: 0, w: 8, h: 12 }, 4).contours[0]
    const rounded = { ...rh, nodes: rh.nodes.map((n) => ({ ...n, r: 1 })) }
    const out = removeSegments(rounded, new Set([0, 1])) // the two right-hand sides
    expect(out).toHaveLength(1)
    // Only the kept top and bottom curves reach a little past the tips; no right-hand corner is left.
    expect(out[0].nodes.every((n) => n.x < 5)).toBe(true)
    expect(out[0].nodes.some((n) => Math.abs(n.y - 6) < 0.5 && n.x > 7)).toBe(false)
  })

  it('drops the corner curve when the two sides are deleted one at a time', () => {
    const rh = makePolygon({ x: 0, y: 0, w: 8, h: 12 }, 4).contours[0] // top, right, bottom, left
    const rounded = { ...rh, nodes: rh.nodes.map((n) => ({ ...n, r: 1 })) }
    const [first] = removeSegments(rounded, new Set([0])) // top → right side
    // The right corner kept its curve, since it still had its lower side.
    const next = first.nodes.findIndex((_, i) => i < first.nodes.length - 1 && Math.abs(first.nodes[i + 1].y - 12) < 1.5 && first.nodes[i + 1].x < 5)
    const out = removeSegments(first, new Set([next])) // now the right → bottom side
    expect(out).toHaveLength(1)
    expect(out[0].nodes.some((n) => Math.abs(n.y - 6) < 1 && n.x > 7)).toBe(false) // no stray curve at the right
  })

  it('leaves sharp corners as plain ends', () => {
    const [u] = removeSegments(makeRect({ x: 0, y: 0, w: 10, h: 10 }).contours[0], new Set([2]))
    expect(u.nodes.map((n) => [n.x, n.y])).toEqual([[0, 10], [0, 0], [10, 0], [10, 10]])
  })
})

describe('rounding skinny shapes', () => {
  it('turns a skinny rectangle with a big radius into an even pill, top and bottom', () => {
    const c = makeRect({ x: 2, y: 2, w: 2, h: 12 }, 3).contours[0]
    // Both ends are half circles of radius 1 (half the width).
    expect(contourD(c)).toBe('M2 3C2 2.448 2.448 2 3 2L3 2C3.552 2 4 2.448 4 3L4 13C4 13.552 3.552 14 3 14L3 14C2.448 14 2 13.552 2 13Z')
  })

  it('handles the same thing on a wide, short rectangle', () => {
    const c = makeRect({ x: 2, y: 6, w: 12, h: 3 }, 3).contours[0]
    const d = contourD(c)
    expect(d).toContain('C13.328 6 14 6.672 14 7.5') // right end: a true half circle
    expect(d).toContain('C2.672 9 2 8.328 2 7.5') // left end matches it
    expect(boundsOf([{ id: 's', contours: [c], fill: false, stroke: true }])).toEqual({ x: 2, y: 6, w: 12, h: 3 })
  })
})

describe('turning back', () => {
  const tri = () => makePolygon({ x: 2, y: 3, w: 10, h: 8 }, 3) // lopsided once turned
  const pts = (s: { contours: { nodes: { x: number; y: number }[] }[] }) => s.contours[0].nodes.map((n) => [Math.round(n.x * 100) / 100, Math.round(n.y * 100) / 100])

  it('lands exactly where it started, turned in several steps', () => {
    let s = tri()
    for (const deg of [30, 15, -20, 40]) s = rotateShapes([s], pivotFor([s]), deg)[0]
    const back = rotateShapes([s], pivotFor([s]), -65)[0]
    expect(pts(back)).toEqual(pts(tri()))
    expect(back.turn?.angle).toBe(0)
  })

  it('turns back to the moved spot after being moved while turned', () => {
    let s = rotateShapes([tri()], pivotFor([tri()]), 30)[0]
    s = mapPoints(s, (p) => ({ x: p.x + 1.5, y: p.y - 1 }))
    const back = rotateShapes([s], pivotFor([s]), -30)[0]
    expect(pts(back)).toEqual(pts(mapPoints(tri(), (p) => ({ x: p.x + 1.5, y: p.y - 1 }))))
  })

  it('remembers the angle through a flip', () => {
    const s = rotateShapes([tri()], pivotFor([tri()]), 30)[0]
    const [f] = flipShapes([s], pivotOf(s), 'x')
    expect(f.turn?.angle).toBe(-30)
  })
})

describe('mirror editing', () => {
  // A house: roof point on the middle line, walls either side.
  const house = (): Shape => ({
    id: 'h',
    fill: false,
    stroke: true,
    contours: [{ closed: true, nodes: [{ x: 8, y: 2, r: 0 }, { x: 14, y: 8, r: 0 }, { x: 14, y: 14, r: 0 }, { x: 2, y: 14, r: 0 }, { x: 2, y: 8, r: 0 }] }],
  })
  const upright = axisSym('x', 8)
  const moved = (s: Shape, i: number, n: Partial<Shape['contours'][0]['nodes'][0]>): Shape => ({
    ...s,
    contours: [{ ...s.contours[0], nodes: s.contours[0].nodes.map((x, j) => (j === i ? { ...x, ...n } : x)) }],
  })

  it('pairs each point with its mirror, and a middle point with itself', () => {
    const m = mirrorPairs(house(), upright)!
    expect(m.links.get('h:0:1')).toEqual(['h:0:4'])
    expect(m.links.get('h:0:2')).toEqual(['h:0:3'])
    expect(m.links.get('h:0:0')).toEqual(['h:0:0'])
  })

  it('copies a moved point to the other side', () => {
    const before = house()
    const out = applyMirror(before, moved(before, 1, { x: 15, y: 7 }), mirrorPairs(before, upright)!)
    expect(out.contours[0].nodes[4]).toMatchObject({ x: 1, y: 7 })
  })

  it('mirrors a curve handle onto the partner, trading in and out', () => {
    const before = house()
    const out = applyMirror(before, moved(before, 1, { out: { x: 15, y: 10 } }), mirrorPairs(before, upright)!)
    expect(out.contours[0].nodes[4].in).toEqual({ x: 1, y: 10 })
  })

  it('keeps a middle point on the line', () => {
    const before = house()
    const out = applyMirror(before, moved(before, 0, { x: 9, y: 1 }), mirrorPairs(before, upright)!)
    expect(out.contours[0].nodes[0]).toMatchObject({ x: 8, y: 1 })
  })

  it('evens out a nearly symmetric shape from its left half', () => {
    const s = house()
    s.contours[0].nodes[1] = { x: 14.25, y: 8.25, r: 0 } // right wall top, a little off
    const out = symmetrize(s, upright)
    expect(out.contours[0].nodes[1]).toMatchObject({ x: 14, y: 8 })
  })

  // A kite along the 45° line through (8, 8): tip and tail on the line, wings either side.
  const kite = (): Shape => ({
    id: 'k',
    fill: true,
    stroke: false,
    contours: [{ closed: true, nodes: [{ x: 13, y: 3, r: 0 }, { x: 10, y: 10, r: 0 }, { x: 4, y: 12, r: 0 }, { x: 6, y: 6, r: 0 }] }],
  })
  const diagonal: Sym = { kind: 'mirror', x: 8, y: 8, angle: 45 }

  it('mirrors across a 45° line exactly, staying on the grid', () => {
    expect(reflectPt({ x: 10, y: 10 }, { x: 8, y: 8 }, 45)).toEqual({ x: 6, y: 6 })
    expect(reflectPt({ x: 9, y: 3 }, { x: 8, y: 8 }, 135)).toEqual({ x: 3, y: 9 })
    const m = mirrorPairs(kite(), diagonal)!
    expect(m.links.get('k:0:1')).toEqual(['k:0:3'])
    expect(m.links.get('k:0:0')).toEqual(['k:0:0'])
    const out = applyMirror(kite(), moved(kite(), 1, { x: 11, y: 10 }), m)
    expect(out.contours[0].nodes[3]).toMatchObject({ x: 6, y: 5 })
  })

  it('holds a point on a slanted line when it is dragged off it', () => {
    const out = applyMirror(kite(), moved(kite(), 0, { x: 14, y: 3 }), mirrorPairs(kite(), diagonal)!)
    expect(out.contours[0].nodes[0]).toMatchObject({ x: 13.5, y: 2.5 })
  })

  it('mirrors across any angle', () => {
    const c = { x: 8, y: 8 }
    const p = reflectPt({ x: 12, y: 8 }, c, 30)
    expect(Math.hypot(p.x - 8, p.y - 8)).toBeCloseTo(4)
    expect(reflectPt(p, c, 30).x).toBeCloseTo(12)
    // At 30° the image of a point straight right of the centre is 60° up from it.
    expect(p.x).toBeCloseTo(10)
    expect(p.y).toBeCloseTo(8 - 2 * Math.sqrt(3))
    expect(sideOf({ x: 0, y: 0 }, { x: 8, y: 8, angle: 45 })).toBe(-1)
    expect(sideOf({ x: 16, y: 16 }, { x: 8, y: 8, angle: 45 })).toBe(1)
  })

  it('evens out from the top-left side of a 45° line', () => {
    const s = kite()
    s.contours[0].nodes[1] = { x: 10.25, y: 9.75, r: 0 }
    const out = symmetrize(s, diagonal, 0.5, 'low')
    expect(out.contours[0].nodes[1]).toMatchObject({ x: 10, y: 10 })
  })

  it('pairs points across two shapes, like a pair of eyes', () => {
    const eye = (id: string, x: number): Shape => ({ id, fill: true, stroke: false, contours: [{ closed: true, nodes: [{ x, y: 6, r: 0 }, { x: x + 2, y: 6, r: 0 }, { x: x + 2, y: 8, r: 0 }, { x, y: 8, r: 0 }] }] })
    const before = [eye('l', 3), eye('r', 11)]
    const m = symPairs(before, upright)!
    expect(m.links.get('l:0:0')).toEqual(['r:0:1'])
    const after = [{ ...before[0], contours: [{ ...before[0].contours[0], nodes: before[0].contours[0].nodes.map((n, i) => (i === 0 ? { ...n, x: 2 } : n)) }] }, before[1]]
    const out = applySym(before, after, m)
    expect(out[1].contours[0].nodes[1]).toMatchObject({ x: 14, y: 6 })
  })

  it('lists the points that have no partner', () => {
    const s = moved(house(), 1, { x: 15, y: 4 })
    expect(unpairedPoints([s], mirrorPairs(s, upright))).toEqual(['h:0:1', 'h:0:4'])
  })

  // A plus: four arms around (8, 8).
  const plus = (): Shape => ({
    id: 'p',
    fill: true,
    stroke: false,
    contours: [{ closed: true, nodes: [[7, 2], [9, 2], [9, 7], [14, 7], [14, 9], [9, 9], [9, 14], [7, 14], [7, 9], [2, 9], [2, 7], [7, 7]].map(([x, y]) => ({ x, y, r: 0 })) }],
  })
  const four: Sym = { kind: 'turn', x: 8, y: 8, n: 4 }

  it('copies an edit to every turn of a shape', () => {
    const m = mirrorPairs(plus(), four)!
    const out = applyMirror(plus(), moved(plus(), 0, { x: 7, y: 1 }), m)
    const at = (i: number) => out.contours[0].nodes[i]
    expect(at(3)).toMatchObject({ x: 15, y: 7 }) // right arm
    expect(at(6)).toMatchObject({ x: 9, y: 15 }) // bottom arm
    expect(at(9)).toMatchObject({ x: 1, y: 9 }) // left arm
  })

  it('evens out every turn from the top', () => {
    const s = plus()
    s.contours[0].nodes[3] = { x: 14.25, y: 7.25, r: 0 }
    expect(symmetrize(s, four).contours[0].nodes[3]).toMatchObject({ x: 14, y: 7 })
  })

  it('makes turned copies, and slanted mirrored copies', () => {
    expect(symCopies([plus()], four)).toHaveLength(3)
    const [c] = symCopies([kite()], { kind: 'mirror', x: 8, y: 8, angle: 135 })
    expect(c.contours[0].nodes[0]).toMatchObject({ x: 3, y: 13 })
  })
})
