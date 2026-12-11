import { describe, expect, it } from 'vitest'
import { newIcon } from './core/model'
import { addLibrary, createLibrary, DEFAULT_ID, deleteLibrary, INDEX_KEY, libKey, readIndex, readLibrary, renameLibrary, setOpen, V1_KEY, writeLibrary, type KV } from './libraries'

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
