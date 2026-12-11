import { describe, expect, it } from 'vitest'
import { libraryToFile, mergeLibraries, parseLibraryFile } from './libraryFile'
import { makeRect } from './geometry'
import { newIcon, withShapes, type Icon, type Library } from './model'

const drawn = (name: string): Icon => withShapes(newIcon(name), 16, [makeRect({ x: 2, y: 2, w: 12, h: 12 })])

describe('library file', () => {
  it('round-trips through the export', () => {
    const lib: Library = { icons: [drawn('a'), drawn('b')], tagColors: { x: '#c9006a' } }
    expect(parseLibraryFile(libraryToFile(lib))).toEqual(lib)
  })

  it('reads the raw localStorage text too', () => {
    const lib: Library = { icons: [drawn('a')] }
    expect(parseLibraryFile(JSON.stringify(lib)).icons[0].id).toBe(lib.icons[0].id)
  })

  it('says what is wrong with a bad file', () => {
    expect(() => parseLibraryFile('nope')).toThrow('JSON')
    expect(() => parseLibraryFile('{"icons":[]}')).toThrow('empty')
    expect(() => parseLibraryFile('{"icons":[{"id":"x","source":16,"variants":{}}]}')).toThrow('16 px')
  })

  it('merges by id and drops the blank starter icon', () => {
    const a = drawn('a')
    const current: Library = { icons: [newIcon(), a], tagColors: { keep: '#2e7d4f' } }
    const incoming: Library = { icons: [{ ...a, name: 'a2' }, drawn('c')], tagColors: { keep: '#000000', fresh: '#2f6fd1' } }
    const { library, added, replaced } = mergeLibraries(current, incoming)
    expect(library.icons.map((i) => i.name)).toEqual(['a2', 'c'])
    expect([added, replaced]).toEqual([1, 1])
    expect(library.tagColors).toEqual({ keep: '#2e7d4f', fresh: '#2f6fd1' })
  })
})
