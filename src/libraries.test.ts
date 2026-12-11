import { describe, expect, it } from 'vitest'
import { newIcon } from './core/model'
import { addLibrary, createLibrary, DEFAULT_ID, deleteLibrary, copyThemeTo, findClashes, importLibraries, INDEX_KEY, pullLibrary, syncState, libKey, readIndex, readLibrary, renameLibrary, setOpen, V1_KEY, writeLibrary, type KV } from './libraries'

function memory(init: Record<string, string> = {}): KV & { data: Record<string, string> } {
  const data = { ...init }
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => void (data[k] = v), removeItem: (k) => void delete data[k] }
}

describe('libraries', () => {
  it('carries the old single library over as My icons and keeps the old key', () => {
    const a = { ...newIcon('Bell'), id: 'bell' }
    const kv = memory({ [V1_KEY]: JSON.stringify({ icons: [a], tagColors: { ui: '#c9006a' } }) })
    const idx = readIndex(kv)
    expect(idx.open).toBe(DEFAULT_ID)
    expect(idx.libs).toEqual([expect.objectContaining({ id: DEFAULT_ID, name: 'My icons', count: 1 })])
    const lib = readLibrary(kv, DEFAULT_ID)
    expect(lib.icons[0].id).toBe('bell')
    expect(lib.tagColors).toEqual({ ui: '#c9006a' })
    expect(kv.data[V1_KEY]).toBeTruthy()
  })

  it('starts fresh with no old library', () => {
    const kv = memory()
    expect(readIndex(kv).libs[0].name).toBe('My icons')
    expect(readLibrary(kv, DEFAULT_ID).icons).toHaveLength(1)
  })

  it('creates, copies, renames, switches and deletes', () => {
    const kv = memory()
    readIndex(kv)
    const first = readLibrary(kv, DEFAULT_ID)
    writeLibrary(kv, { ...first, icons: [...first.icons, { ...newIcon('Two'), id: 'two' }] })
    expect(readIndex(kv).libs[0].count).toBe(2)

    const copy = createLibrary(kv, 'Copy', readLibrary(kv, DEFAULT_ID))
    expect(readIndex(kv).open).toBe(copy)
    const copied = readLibrary(kv, copy)
    expect(copied.icons).toHaveLength(2)
    // New ids, so saving both to the database never mixes them up.
    expect(copied.icons.map((i) => i.id)).not.toContain('two')

    renameLibrary(kv, copy, 'Outline set')
    expect(readIndex(kv).libs.find((l) => l.id === copy)?.name).toBe('Outline set')
    expect(readLibrary(kv, copy).name).toBe('Outline set')

    setOpen(kv, DEFAULT_ID)
    expect(deleteLibrary(kv, copy)).toBe(DEFAULT_ID)
    expect(kv.data[libKey(copy)]).toBeUndefined()
    expect(() => deleteLibrary(kv, DEFAULT_ID)).toThrow(/default/)
  })

  it('always keeps a default library', () => {
    const kv = memory({ [INDEX_KEY]: JSON.stringify({ open: 'x', libs: [{ id: 'x', name: 'X', count: 0, updatedAt: '' }] }) })
    const idx = readIndex(kv)
    expect(idx.libs.map((l) => l.id)).toEqual([DEFAULT_ID, 'x'])
    expect(idx.open).toBe('x')
    expect(readLibrary(kv, DEFAULT_ID).name).toBe('My icons')
  })

  it('recovers from a broken index', () => {
    const kv = memory({ [INDEX_KEY]: '{not json' })
    expect(readIndex(kv).libs).toHaveLength(1)
    const kv2 = memory({ [INDEX_KEY]: JSON.stringify({ open: 'gone', libs: [{ id: 'x', name: 'X', count: 0, updatedAt: '' }] }) })
    // The default library comes back first, and a missing open library falls back to it.
    expect(readIndex(kv2).libs.map((l) => l.id)).toEqual([DEFAULT_ID, 'x'])
    expect(readIndex(kv2).open).toBe(DEFAULT_ID)
  })

  it('keeps a library from the database under its own id and opens it', () => {
    const kv = memory()
    readIndex(kv)
    const id = addLibrary(kv, { id: 'a1b2', name: 'Supabase set', icons: [{ ...newIcon('Run'), id: 'run' }] })
    expect(id).toBe('a1b2')
    expect(readIndex(kv).open).toBe('a1b2')
    expect(readLibrary(kv, 'a1b2').icons.map((i) => i.id)).toEqual(['run'])
  })
})

describe('importing libraries', () => {
  const lib = (id: string, name: string, iconId = `${id}-icon`) => ({ id, name, icons: [{ ...newIcon('Bell'), id: iconId }] })

  it('adds a library with no clash as it is', () => {
    const kv = memory()
    readIndex(kv)
    expect(findClashes(kv, [lib('brand', 'Brand')])).toEqual([])
    expect(importLibraries(kv, [lib('brand', 'Brand')], 'keep')).toEqual(['brand'])
    expect(readLibrary(kv, 'brand').icons[0].id).toBe('brand-icon')
  })

  it('finds clashes by id and by name', () => {
    const kv = memory()
    addLibrary(kv, lib('brand', 'Brand'))
    expect(findClashes(kv, [lib('brand', 'Other'), lib('x', 'brand '), lib('y', 'New')]).map((c) => c.local.id)).toEqual(['brand', 'brand'])
  })

  it('keeps both under a new name, id and icon ids', () => {
    const kv = memory()
    addLibrary(kv, lib('brand', 'Brand'))
    const [id] = importLibraries(kv, [lib('brand', 'Brand')], 'keep')
    expect(id).not.toBe('brand')
    const copy = readLibrary(kv, id)
    expect(copy.name).toBe('Brand (2)')
    expect(copy.icons[0].id).not.toBe('brand-icon')
    expect(readLibrary(kv, 'brand').icons[0].id).toBe('brand-icon')
  })

  it('replaces the matching library and keeps its id', () => {
    const kv = memory()
    addLibrary(kv, lib('brand', 'Brand'))
    const ids = importLibraries(kv, [lib('other', 'Brand', 'fresh')], 'replace')
    expect(ids).toEqual(['brand'])
    expect(readLibrary(kv, 'brand').icons[0].id).toBe('fresh')
    expect(readIndex(kv).libs.filter((l) => l.name === 'Brand')).toHaveLength(1)
  })
})

describe('database copies', () => {
  const drawn = (id: string) => {
    const i = { ...newIcon('Bell'), id }
    i.variants[i.source] = { shapes: [{ id: `${id}-s`, kind: 'rect', x: 4, y: 4, w: 8, h: 8, r: 0, fill: true, stroke: false }] } as never
    return i
  }

  it('says import, pull or open', () => {
    const kv = memory()
    readIndex(kv)
    expect(syncState(kv, { id: 'brand', ids: ['a'] })).toEqual({ kind: 'import' })
    // My icons here is the empty starter, the database holds two icons under the same id.
    expect(syncState(kv, { id: DEFAULT_ID, ids: ['a', 'b'] })).toEqual({ kind: 'pull', missing: 2 })
    pullLibrary(kv, { id: DEFAULT_ID, name: 'My icons', icons: [drawn('a'), drawn('b')] })
    expect(syncState(kv, { id: DEFAULT_ID, ids: ['a', 'b'] })).toEqual({ kind: 'open' })
  })

  it('fills an empty My icons from the database and keeps its name', () => {
    const kv = memory()
    readIndex(kv)
    expect(pullLibrary(kv, { id: DEFAULT_ID, name: 'Old name', icons: [drawn('a'), drawn('b')], style: { themes: [] } as never })).toBe(2)
    const lib = readLibrary(kv, DEFAULT_ID)
    expect(lib.name).toBe('My icons')
    expect(lib.icons.map((i) => i.id)).toEqual(['a', 'b'])
    expect(lib.style).toEqual({ themes: [] })
  })

  it('only adds what is missing and keeps local edits', () => {
    const kv = memory()
    const mine = { ...drawn('a'), name: 'Edited here' }
    addLibrary(kv, { id: 'brand', name: 'Brand', icons: [mine, drawn('local-only')], tagColors: { ui: '#c9006a' } })
    const added = pullLibrary(kv, { id: 'brand', name: 'Brand', icons: [drawn('a'), drawn('b')], tagColors: { ui: '#000000', nav: '#2f6fd1' } })
    expect(added).toBe(1)
    const lib = readLibrary(kv, 'brand')
    expect(lib.icons.map((i) => i.id)).toEqual(['a', 'local-only', 'b'])
    expect(lib.icons[0].name).toBe('Edited here')
    expect(lib.tagColors).toEqual({ ui: '#c9006a', nav: '#2f6fd1' })
  })
})

describe('copying a theme', () => {
  it('adds it to the other library under a new id, renaming on a clash', async () => {
    const { starterTheme } = await import('./core/theme')
    const kv = memory()
    addLibrary(kv, { id: 'brand', name: 'Brand', icons: [{ ...newIcon('Bell'), id: 'b' }] })
    const theme = { ...starterTheme(), id: 't1', name: 'Night' }
    expect(copyThemeTo(kv, 'brand', theme, 'My icons')).toBe('Night')
    expect(copyThemeTo(kv, 'brand', theme, 'My icons')).toBe('Night (from My icons)')
    const themes = readLibrary(kv, 'brand').style!.themes!
    expect(themes.map((t) => t.name)).toEqual(['Night', 'Night (from My icons)'])
    expect(themes.every((t) => t.id !== 't1')).toBe(true)
    expect(readLibrary(kv, 'brand').icons[0].id).toBe('b')
  })
})
