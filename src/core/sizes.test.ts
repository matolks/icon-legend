import { describe, expect, it } from 'vitest'
import { boundsOf, makeRect } from './geometry'
import { copySize, newIcon, shapesFor, withShapes, withStroke, type Icon } from './model'

const box = (i: Icon, size: number) => boundsOf(shapesFor(i, size))
const own = (i: Icon, size: number) => i.variants[size].shapes !== null

describe('drawing on two sizes', () => {
  it('copies whatever you draw first to the other size, whichever size that is', () => {
    const on16 = withShapes(newIcon(), 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 })])
    expect(box(on16, 24)).toEqual({ x: 3, y: 3, w: 18, h: 18 })

    const on24 = withShapes(newIcon(), 24, [makeRect({ x: 3, y: 3, w: 18, h: 18 })])
    expect(on24.source).toBe(24)
    expect(own(on24, 16)).toBe(false)
    expect(box(on24, 16)).toEqual({ x: 2, y: 2, w: 12, h: 12 })
  })

  it('editing the copy gives it its own drawing and leaves the first alone', () => {
    const a = withShapes(newIcon(), 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 })])
    const b = withShapes(a, 24, [makeRect({ x: 4, y: 4, w: 10, h: 10 })])
    expect(own(b, 24)).toBe(true)
    expect(b.source).toBe(16)
    expect(box(b, 16)).toEqual({ x: 2, y: 2, w: 12, h: 12 })
  })

  it('going back and editing the first leaves the second alone', () => {
    const a = withShapes(newIcon(), 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 })])
    const b = withShapes(a, 24, [makeRect({ x: 4, y: 4, w: 10, h: 10 })])
    const c = withShapes(b, 16, [makeRect({ x: 1, y: 1, w: 6, h: 6 })])
    expect(box(c, 24)).toEqual({ x: 4, y: 4, w: 10, h: 10 })
    const d = withShapes(c, 24, [makeRect({ x: 5, y: 5, w: 2, h: 2 })])
    expect(box(d, 16)).toEqual({ x: 1, y: 1, w: 6, h: 6 })
  })

  it('reverts a size to the other one in either direction', () => {
    const a = withShapes(newIcon(), 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 })])
    const b = withShapes(a, 24, [makeRect({ x: 4, y: 4, w: 10, h: 10 })])

    const back = copySize(b, 24, 16) // the 24 copies the 16 again
    expect(own(back, 24)).toBe(false)
    expect(box(back, 24)).toEqual({ x: 3, y: 3, w: 18, h: 18 })

    const other = copySize(b, 16, 24) // the 16 takes the 24's drawing instead
    expect(other.source).toBe(24)
    expect(box(other, 16)).toEqual(boundsOf([makeRect({ x: 4 * (2 / 3), y: 4 * (2 / 3), w: 10 * (2 / 3), h: 10 * (2 / 3) })]))
    expect(box(other, 24)).toEqual({ x: 4, y: 4, w: 10, h: 10 })
  })
})

describe('strokes on copies', () => {
  it('carries a new main stroke to the copy in proportion', () => {
    const icon = withStroke(newIcon(), 16, 2)
    expect(icon.variants[24].strokeWidth).toBe(3)
  })

  it('leaves a size with its own drawing alone', () => {
    const a = withShapes(newIcon(), 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 })])
    const b = withShapes(withStroke(a, 24, 1.25), 24, [makeRect({ x: 4, y: 4, w: 10, h: 10 })])
    expect(withStroke(b, 16, 2).variants[24].strokeWidth).toBe(1.25)
  })

  it('gives a size that goes back to copying the proportional stroke', () => {
    const a = withStroke(withShapes(newIcon(), 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 })]), 16, 2)
    const own = withShapes(withStroke(a, 24, 1), 24, [makeRect({ x: 4, y: 4, w: 10, h: 10 })])
    expect(copySize(own, 24, 16).variants[24].strokeWidth).toBe(3)
  })
})
