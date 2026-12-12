import { describe, expect, it } from 'vitest'
import { librariesToFile, libraryToFile, mergeLibraries, parseLibrariesFile, parseLibraryFile } from './libraryFile'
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
    // Without replace, the ones already here stay as they are.
    const keep = mergeLibraries(current, incoming, false)
    expect(keep.library.icons.map((i) => i.name)).toEqual(['c', 'a'])
    expect([keep.added, keep.replaced]).toEqual([1, 0])
  })
})

describe('several libraries in one file', () => {
  const icon = { ...newIcon('Bell'), id: 'bell' }
  it('round-trips and keeps ids, names and style', () => {
    const libs: Library[] = [
      { id: 'a', name: 'A', icons: [icon], tagColors: { ui: '#c9006a' } },
      { id: 'b', name: 'B', icons: [icon] },
    ]
    const back = parseLibrariesFile(librariesToFile(libs))
    expect(back.map((l) => [l.id, l.name])).toEqual([['a', 'A'], ['b', 'B']])
    expect(back[0].tagColors).toEqual({ ui: '#c9006a' })
  })

  it('reads a single library file too', () => {
    expect(parseLibrariesFile(libraryToFile({ id: 'a', name: 'A', icons: [icon] }))).toHaveLength(1)
  })

  it('names the broken library', () => {
    expect(() => parseLibrariesFile(JSON.stringify({ libraries: [{ name: 'Ok', icons: [icon] }, { name: 'Bad', icons: [] }] }))).toThrow('“Bad”: That library is empty.')
  })
})
