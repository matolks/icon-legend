import { describe, expect, it } from 'vitest'
import { svgToShapes } from './svgImport'

const LINE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
  <title>bell</title>
  <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
  <circle cx="12" cy="20" r="1.5"/>
  <rect x="2" y="2" width="4" height="4" rx="1"/>
  <polyline points="1,1 3,3 5,1"/>
</svg>`

describe('reading SVG icons', () => {
  it('reads paths and shapes, with the <svg> tag’s paint', () => {
    const shapes = svgToShapes(LINE_ICON, 24)
    expect(shapes).toHaveLength(4)
    expect(shapes.every((s) => s.stroke && !s.fill)).toBe(true)
    const [bell, dot, box, zig] = shapes
    expect(bell.contours[0].closed).toBe(false)
    expect(bell.contours[0].nodes[0]).toMatchObject({ x: 6, y: 8 })
    // The half circle on top passes through its peak.
    expect(bell.contours[0].nodes[1]).toMatchObject({ x: 12, y: 2 })
    expect(bell.contours[0].nodes[2]).toMatchObject({ x: 18, y: 8 })
    // The arc and the curve keep their handles.
    expect(bell.contours[0].nodes.some((n) => n.out)).toBe(true)
    expect(dot.contours[0].nodes).toHaveLength(4)
    expect(dot.contours[0].nodes[0]).toMatchObject({ x: 12, y: 18.5 })
    expect(box.contours[0].nodes[0].r).toBe(1)
    expect(zig.contours[0]).toMatchObject({ closed: false })
  })

  it('scales the viewBox to the size and reads fills', () => {
    const [s] = svgToShapes('<svg viewBox="0 0 48 48"><path d="M0 0h48v48H0z" fill="#000"/></svg>', 24)
    expect(s.fill).toBe(true)
    expect(s.contours[0].nodes.map((n) => [n.x, n.y])).toEqual([[0, 0], [24, 0], [24, 24], [0, 24]])
  })

  it('reads relative commands, packed numbers and arc flags', () => {
    const [s] = svgToShapes('<svg viewBox="0 0 24 24" fill="none" stroke="#000"><path d="M2 2l4 0-2.5.5a1 1 0 011 1"/></svg>', 24)
    const pts = s.contours[0].nodes.map((n) => [n.x, n.y])
    expect(pts.slice(0, 3)).toEqual([[2, 2], [6, 2], [3.5, 2.5]])
    expect(pts.at(-1)).toEqual([4.5, 3.5])
  })

  it('skips what it can’t read', () => {
    expect(svgToShapes('not an svg', 24)).toEqual([])
    expect(svgToShapes('<svg viewBox="0 0 24 24"><defs><path d="M0 0h1"/></defs><text>Hi</text></svg>', 24)).toEqual([])
  })
})
