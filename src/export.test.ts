import { describe, expect, it } from 'vitest'
import { combine } from './boolean'
import { statusOf, toRow } from './database'
import { exportFiles, isBlank, svgFor, svgsFor } from './export'
import { makeRect } from './geometry'
import { newIcon, type Icon } from './model'

function drawn(name: string): Icon {
  const icon = newIcon(name)
  icon.variants[24].shapes = [makeRect({ x: 2, y: 2, w: 20, h: 20 })]
  return icon
}

describe('choosing what to download', () => {
  it('includes every size of every chosen icon', () => {
    expect(Object.keys(exportFiles([drawn('a'), drawn('b')]))).toHaveLength(10)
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
    icon.variants[24].shapes = [combine([makeRect({ x: 2, y: 2, w: 12, h: 12 }), makeRect({ x: 8, y: 8, w: 12, h: 12 })], 'unite')!]
    expect(svgFor(icon, 24).match(/<path/g)).toHaveLength(1)
  })
})

describe('database rows', () => {
  it('stores finished SVGs alongside the editable icon', () => {
    const icon = drawn('Box')
    const row = toRow(icon)
    expect(row).toMatchObject({ id: icon.id, name: 'Box', source_size: 24, data: icon })
    expect(Object.keys(row.svgs)).toEqual(['16', '20', '24', '32', '48'])
  })

  it('tells new, stored and edited icons apart', () => {
    const icon = drawn('Box')
    const stored = { id: icon.id, name: icon.name, svgs: svgsFor(icon) }
    expect(statusOf(icon, undefined)).toBe('new')
    expect(statusOf(icon, stored)).toBe('saved')
    expect(statusOf({ ...icon, name: 'Crate' }, stored)).toBe('changed')
    const redrawn = drawn('Box')
    redrawn.variants[24].shapes = [makeRect({ x: 4, y: 4, w: 4, h: 4 })]
    expect(statusOf(redrawn, stored)).toBe('changed')
  })
})
