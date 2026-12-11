import { describe, expect, it } from 'vitest'
import { makeRect } from './geometry'
import { newIcon, withShapes, type Library } from './model'
import { findRepeat, grouped, lookAlike, nameMatch, normName } from './repeats'

const box = (name: string, x = 4, w = 16) => withShapes(newIcon(name, { sizes: [24] }), 24, [{ ...makeRect({ x, y: 4, w, h: 16 }, 2), fill: false, stroke: true }])

describe('repeats', () => {
  it('reads names plainly', () => {
    expect(normName('Trash Cans icon')).toBe('trash can')
    expect(normName('Settings')).toBe('setting')
  })

  it('finds same, near and typo names but not variations', () => {
    expect(nameMatch('Trash', 'trash')).toBe('same')
    expect(nameMatch('Bookmarks', 'bookmark')).toBe('same')
    expect(nameMatch('Trash', 'Delete')).toBe('near')
    expect(nameMatch('Settings', 'Gear')).toBe('near')
    expect(nameMatch('Arrow left', 'Left arrow')).toBe('near')
    expect(nameMatch('Calender', 'Calendar')).toBe('near')
    expect(nameMatch('Bell', 'Bell off')).toBe(null)
    expect(nameMatch('Bell', 'Ball')).toBe(null)
  })

  it('checks a name against the library, leaving a variation’s own group alone', () => {
    const bell = box('Bell')
    const lib: Library = { icons: [bell, box('Gear')] }
    expect(findRepeat('Settings', lib)).toMatchObject({ kind: 'near', icon: { name: 'Gear' } })
    expect(findRepeat('bell', lib)).toMatchObject({ kind: 'same' })
    expect(findRepeat('Notification', lib)?.kind).toBe('near')
    expect(findRepeat('Notification', lib, { variantOf: bell.id })).toBe(null)
    expect(findRepeat('Rocket', lib)).toBe(null)
  })

  it('spots a drawing that looks almost the same', () => {
    const a = box('Card')
    const lib: Library = { icons: [a] }
    expect(lookAlike(a.variants[24].shapes!, 24, 1.5, lib)?.icon.name).toBe('Card')
    expect(lookAlike(a.variants[24].shapes!, 24, 1.5, lib, { variantOf: a.id })).toBe(null)
    const dot = box('Dot', 10, 4).variants[24].shapes!
    expect(lookAlike(dot, 24, 1.5, lib)).toBe(null)
  })

  it('groups variations under their original', () => {
    const bell = box('Bell')
    const off = { ...box('Bell off'), variantOf: bell.id }
    const home = box('Home')
    const lib: Library = { icons: [off, home, bell] }
    expect(grouped(lib.icons, lib).map((i) => i.name)).toEqual(['Home', 'Bell', 'Bell off'])
  })
})
