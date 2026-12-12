import { describe, expect, it } from 'vitest'
import { makeRect } from './geometry'
import { newIcon, withShapes, type Library } from './model'
import { checkIncoming, duplicates, freeName, prepareIncoming, sameLook } from './transfer'

const box = (name: string, x = 4, w = 16) => withShapes(newIcon(name, { sizes: [24] }), 24, [{ ...makeRect({ x, y: 4, w, h: 16 }, 2), fill: false, stroke: true }])
const dot = (name: string) => withShapes(newIcon(name, { sizes: [24] }), 24, [{ ...makeRect({ x: 10, y: 10, w: 4, h: 4 }, 2), fill: true, stroke: false }])

describe('transfer', () => {
  it('finds a free name', () => {
    const lib: Library = { icons: [box('Bell'), box('Bell 2')] }
    expect(freeName('Bell', lib)).toBe('Bell 3')
    expect(freeName('Gear', lib)).toBe('Gear')
    expect(freeName('Gear', lib, ['Gear'])).toBe('Gear 2')
  })

  it('checks each incoming icon against the target', () => {
    const target: Library = { icons: [box('Bell', 2, 20), box('Gear', 2, 20)] }
    const rows = checkIncoming([box('Bell', 4, 10), dot('Settings'), box('Card', 2, 20)], target)
    expect(rows[0]).toMatchObject({ name: 'Bell 2', keep: true, repeat: { kind: 'same' } })
    expect(rows[1]).toMatchObject({ name: 'Settings', keep: true, repeat: { kind: 'near' } })
    // Same drawing under another name: most likely the same icon, so left out unless ticked.
    expect(rows[2]).toMatchObject({ name: 'Card', keep: false, repeat: { kind: 'look' } })
  })

  it('gives fresh ids, keeps links inside the batch, and drops what was left out', () => {
    const bell = box('Bell')
    const off = { ...dot('Bell off'), variantOf: bell.id }
    const lone = { ...dot('Mute'), variantOf: 'not-here' }
    const target: Library = { icons: [] }
    const rows = checkIncoming([bell, off, lone, box('Skip me', 1, 3)], target)
    rows[3].keep = false
    const { icons } = prepareIncoming(rows, target, false)
    expect(icons.map((i) => i.name)).toEqual(['Bell', 'Bell off', 'Mute'])
    expect(icons[0].id).not.toBe(bell.id)
    expect(icons[1].variantOf).toBe(icons[0].id)
    expect(icons[2].variantOf).toBeUndefined()
    // The originals are untouched.
    expect(off.variantOf).toBe(bell.id)
  })

  it('takes on the target’s sizes and, when asked, its look', () => {
    const target: Library = { icons: [], style: { sizes: [16, 24], strokes: { 16: 1, 24: 1 } } }
    const card = box('Card')
    const rows = checkIncoming([card], target)
    const kept = prepareIncoming(rows, target, false).icons[0]
    expect(Object.keys(kept.variants).map(Number).sort((a, b) => a - b)).toEqual([16, 24])
    expect(kept.variants[24].strokeWidth).toBe(card.variants[24].strokeWidth)
    const matched = prepareIncoming(rows, target, true).icons[0]
    expect(matched.variants[24].strokeWidth).toBe(1)
  })

  it('knows when two looks are the same', () => {
    expect(sameLook(undefined, {})).toBe(true)
    expect(sameLook({ sizes: [24], strokes: { 24: 2 } }, { sizes: [24], strokes: { 24: 2 } })).toBe(true)
    expect(sameLook({ sizes: [24], strokes: { 24: 2 } }, { sizes: [24], strokes: { 24: 1.5 } })).toBe(false)
    expect(sameLook({ corner: 2 }, { corner: 0 })).toBe(false)
  })

  it('pastes into the same library as copies', () => {
    const bell = box('Bell')
    const lib: Library = { icons: [bell, box('Bell copy')] }
    const [copy] = duplicates([bell], lib)
    expect(copy.name).toBe('Bell copy 2')
    expect(copy.id).not.toBe(bell.id)
    expect(copy.variants[24].shapes).toEqual(bell.variants[24].shapes)
  })
})
