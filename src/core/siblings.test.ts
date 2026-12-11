import { describe, expect, it } from 'vitest'
import { makeRect } from './geometry'
import { newIcon, withShapes, type Icon } from './model'
import { pickSiblings } from './siblings'

const drawn = (name: string, tags?: string[]): Icon => ({ ...withShapes(newIcon(name), 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 })]), tags })

describe('pickSiblings', () => {
  it('prefers icons that share a tag and skips the icon itself and empty ones', () => {
    const me = drawn('Car', ['transport'])
    const lib = { icons: [me, drawn('Bell'), newIcon('Empty'), drawn('Bus', ['transport']), drawn('Sun')] }
    expect(pickSiblings(lib, 16, me.id, me.tags).map((s) => s.name)).toEqual(['Bus', 'Bell', 'Sun'])
    expect(pickSiblings(lib, 24, me.id).map((s) => s.shapes[0].contours[0].nodes[0])).toEqual([{ x: 3, y: 3, r: 0 }, { x: 3, y: 3, r: 0 }, { x: 3, y: 3, r: 0 }].map((p) => expect.objectContaining(p)))
  })
})
