import { describe, expect, it } from 'vitest'
import { combine } from './core/boolean'
import { statusOf, toRow } from './database'
import { exportFiles, isBlank, svgFor, svgsFor } from './core/export'
import { holesOf, makeRect, strokeD } from './core/geometry'
import { newIcon, type Icon } from './core/model'

function drawn(name: string): Icon {
  const icon = newIcon(name)
  icon.variants[16].shapes = [makeRect({ x: 2, y: 2, w: 12, h: 12 })]
  return icon
}

describe('choosing what to download', () => {
  it('includes every size of every chosen icon', () => {
    expect(Object.keys(exportFiles([drawn('a'), drawn('b')]))).toHaveLength(4)
  })

  it('can limit a download to one size', () => {
    expect(Object.keys(exportFiles([drawn('Star')], 24))).toEqual(['star/star-24.svg'])
  })

  it('leaves out icons that lack the requested size', () => {
    expect(Object.keys(exportFiles([drawn('a')], 99))).toEqual([])
  })

  it('keeps icons with the same name apart', () => {
    expect(Object.keys(exportFiles([drawn('a'), drawn('a')], 24))).toEqual(['a/a-24.svg', 'a-2/a-2-24.svg'])
  })

  it('treats an icon with no shapes as blank', () => {
    expect(isBlank(newIcon())).toBe(true)
    expect(isBlank(drawn('a'))).toBe(false)
  })
})

describe('flattened export', () => {
  it('writes a combined shape as a single path', () => {
    const icon = newIcon('x')
    icon.variants[16].shapes = [combine([makeRect({ x: 2, y: 2, w: 8, h: 8 }), makeRect({ x: 6, y: 6, w: 8, h: 8 })], 'unite')!]
    expect(svgFor(icon, 24).match(/<path/g)).toHaveLength(1)
  })
})

describe('database rows', () => {
  it('stores finished SVGs alongside the editable icon', () => {
    const icon = drawn('Box')
    const row = toRow(icon)
    expect(row).toMatchObject({ id: icon.id, name: 'Box', source_size: 16, data: icon })
    expect(Object.keys(row.svgs)).toEqual(['16', '24'])
  })

  it('tells new, stored and edited icons apart', () => {
    const icon = drawn('Box')
    const stored = { id: icon.id, name: icon.name, svgs: svgsFor(icon) }
    expect(statusOf(icon, undefined)).toBe('new')
    expect(statusOf(icon, stored)).toBe('saved')
    expect(statusOf({ ...icon, name: 'Crate' }, stored)).toBe('changed')
    const redrawn = drawn('Box')
    redrawn.variants[16].shapes = [makeRect({ x: 4, y: 4, w: 4, h: 4 })]
    expect(statusOf(redrawn, stored)).toBe('changed')
  })
})

describe('strokes on the outside only', () => {
  const holed = (fill: boolean, stroke: boolean) => {
    const icon = newIcon('Pencil')
    const outer = makeRect({ x: 2, y: 2, w: 12, h: 8 })
    const hole = makeRect({ x: 4, y: 4, w: 2, h: 2 })
    icon.variants[16].shapes = [{ ...combine([outer, hole], 'subtract')!, fill, stroke }]
    return icon
  }

  it('finds the hole', () => {
    const s = holed(true, true).variants[16].shapes![0]
    expect(holesOf(s)).toEqual([false, true])
  })

  it('strokes only the outside of a filled shape, so the hole keeps its size', () => {
    const s = holed(true, true).variants[16].shapes![0]
    expect(strokeD(s)).toBe('M2 2L14 2L14 10L2 10Z')
  })

  it('exports the fill and the outer stroke as two paths', () => {
    const svg = svgFor(holed(true, true), 16)
    expect(svg).toContain('fill="currentColor" stroke="none" fill-rule="evenodd"/>')
    expect(svg).toContain('<path d="M2 2L14 2L14 10L2 10Z"/>')
  })

  it('leaves unfilled outlines and fill-only shapes as one path', () => {
    expect(svgFor(holed(false, true), 16).match(/<path/g)).toHaveLength(1)
    expect(svgFor(holed(true, false), 16).match(/<path/g)).toHaveLength(1)
  })
})
