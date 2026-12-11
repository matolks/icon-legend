import { isBlank } from './core/export'
import { newIcon, uid, type Library } from './core/model'
import { newThemeId, type Theme } from './core/theme'

/**
 * Several libraries in one browser. Each lives under its own localStorage key, so every save
 * stays small, and an index lists them and remembers which is open.
 *
 * The first run after this change wraps the old single library (icon-legend.library.v1) as
 * "My icons" with the id "default", the same id the database uses for rows saved before
 * libraries existed. The v1 key is left in place as a backup.
 */

export type LibEntry = { id: string; name: string; count: number; updatedAt: string }
export type LibIndex = { open: string; libs: LibEntry[] }
export type KV = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

export const INDEX_KEY = 'icon-legend.libraries.v1'
export const V1_KEY = 'icon-legend.library.v1'
export const DEFAULT_ID = 'default'
export const libKey = (id: string) => `icon-legend.library.v2.${id}`

const now = () => new Date().toISOString()
const fresh = (id: string, name: string): Library => ({ id, name, icons: [newIcon()], updatedAt: now() })
const entryOf = (lib: Library): LibEntry => ({ id: lib.id!, name: lib.name || 'Untitled library', count: lib.icons.length, updatedAt: lib.updatedAt ?? now() })

function parse<T>(raw: string | null): T | null {
  if (!raw) return null
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function put(kv: KV, key: string, value: unknown) {
  try {
    kv.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked: the session keeps working */
  }
}

/** The index, made (and the old library carried over) on first use. */
export function readIndex(kv: KV): LibIndex {
  const idx = parse<LibIndex>(kv.getItem(INDEX_KEY))
  if (idx?.libs?.length) {
    // The default library is always there, so a library always has somewhere to start.
    if (!idx.libs.some((l) => l.id === DEFAULT_ID)) {
      const made = fresh(DEFAULT_ID, 'My icons')
      put(kv, libKey(DEFAULT_ID), made)
      idx.libs = [entryOf(made), ...idx.libs]
      put(kv, INDEX_KEY, idx)
    }
    return idx.libs.some((l) => l.id === idx.open) ? idx : { ...idx, open: idx.libs[0].id }
  }

  const old = parse<Library>(kv.getItem(V1_KEY))
  const first: Library = old?.icons?.length ? { ...old, id: DEFAULT_ID, name: old.name || 'My icons', updatedAt: now() } : fresh(DEFAULT_ID, 'My icons')
  put(kv, libKey(DEFAULT_ID), first)
  const made = { open: DEFAULT_ID, libs: [entryOf(first)] }
  put(kv, INDEX_KEY, made)
  return made
}

export function readLibrary(kv: KV, id: string): Library {
  const lib = parse<Library>(kv.getItem(libKey(id)))
  if (lib?.icons?.length) return { ...lib, id }
  const name = readIndex(kv).libs.find((l) => l.id === id)?.name ?? 'Untitled library'
  return fresh(id, name)
}

/** Save a library and keep its line in the index (name, icon count) in step. */
export function writeLibrary(kv: KV, lib: Library) {
  if (!lib.id) throw new Error('A library needs an id to be saved.')
  const stamped = { ...lib, updatedAt: now() }
  put(kv, libKey(lib.id), stamped)
  const idx = readIndex(kv)
  const entry = entryOf(stamped)
  const libs = idx.libs.some((l) => l.id === lib.id) ? idx.libs.map((l) => (l.id === lib.id ? entry : l)) : [...idx.libs, entry]
  put(kv, INDEX_KEY, { ...idx, libs })
}

export function setOpen(kv: KV, id: string): LibIndex {
  const idx = readIndex(kv)
  const next = idx.libs.some((l) => l.id === id) ? { ...idx, open: id } : idx
  put(kv, INDEX_KEY, next)
  return next
}

/** A new library, empty or from a copy. Icons in a copy get new ids, so the database never confuses the two. */
export function createLibrary(kv: KV, name: string, copyOf?: Library): string {
  const id = uid()
  const lib: Library = copyOf
    ? { ...structuredClone(copyOf), id, name, updatedAt: now(), icons: copyOf.icons.map((i) => ({ ...structuredClone(i), id: uid() })) }
    : { ...fresh(id, name), style: undefined }
  writeLibrary(kv, lib)
  setOpen(kv, id)
  return id
}

export function renameLibrary(kv: KV, id: string, name: string) {
  const lib = readLibrary(kv, id)
  writeLibrary(kv, { ...lib, name: name.trim() || lib.name })
}

/** Remove a library from this browser. The default one stays. Returns the library to open next. */
export function deleteLibrary(kv: KV, id: string): string {
  if (id === DEFAULT_ID) throw new Error('The default library can’t be deleted.')
  const idx = readIndex(kv)
  kv.removeItem(libKey(id))
  const libs = idx.libs.filter((l) => l.id !== id)
  const open = idx.open === id ? libs[0].id : idx.open
  put(kv, INDEX_KEY, { open, libs })
  return open
}

/** Keep a library made elsewhere (the database, a file) under its own id, and open it. */
export function addLibrary(kv: KV, lib: Library): string {
  writeLibrary(kv, lib)
  setOpen(kv, lib.id!)
  return lib.id!
}

/** Libraries in a file that match one here, by id or by name. */
export function findClashes(kv: KV, incoming: Library[]): { incoming: Library; local: LibEntry }[] {
  const libs = readIndex(kv).libs
  const out: { incoming: Library; local: LibEntry }[] = []
  for (const lib of incoming) {
    const name = (lib.name ?? '').trim().toLowerCase()
    const local = libs.find((l) => l.id === lib.id) ?? (name ? libs.find((l) => l.name.trim().toLowerCase() === name) : undefined)
    if (local) out.push({ incoming: lib, local })
  }
  return out
}

/**
 * Add libraries from a file. A library that matches one here (see findClashes) either
 * replaces it, keeping its id, or is kept beside it under a new id and a name like
 * "Brand (2)", with new icon ids so the database never mixes the two up.
 * Returns the ids written, in order.
 */
export function importLibraries(kv: KV, incoming: Library[], onClash: 'keep' | 'replace'): string[] {
  const clashes = new Map(findClashes(kv, incoming).map((c) => [c.incoming, c.local]))
  const ids: string[] = []
  for (const lib of incoming) {
    const local = clashes.get(lib)
    let out: Library
    if (local && onClash === 'replace') {
      out = { ...lib, id: local.id, name: lib.name || local.name }
    } else {
      const taken = new Set(readIndex(kv).libs.map((l) => l.name.trim().toLowerCase()))
      const base = lib.name?.trim() || 'Imported library'
      let name = base
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} (${n})`
      const idFree = lib.id && !readIndex(kv).libs.some((l) => l.id === lib.id)
      out = idFree
        ? { ...lib, name }
        : { ...structuredClone(lib), id: uid(), name, icons: lib.icons.map((i) => ({ ...structuredClone(i), id: uid() })) }
    }
    writeLibrary(kv, out)
    ids.push(out.id!)
  }
  return ids
}

/**
 * How a library in the database stands against this browser: not here yet, here but missing
 * some of its icons (often an empty copy), or here with all of them.
 */
export type SyncState = { kind: 'import' } | { kind: 'pull'; missing: number } | { kind: 'open' }

export function syncState(kv: KV, remote: { id: string; ids: string[] }): SyncState {
  if (!readIndex(kv).libs.some((l) => l.id === remote.id)) return { kind: 'import' }
  const here = new Set(readLibrary(kv, remote.id).icons.filter((i) => !isBlank(i)).map((i) => i.id))
  const missing = remote.ids.filter((id) => !here.has(id)).length
  return missing ? { kind: 'pull', missing } : { kind: 'open' }
}

/**
 * Bring a database library into this browser without losing anything here. A copy with no
 * drawn icons takes the database's whole; otherwise only icons missing here are added, and
 * icons already here, the name, style and tag colours stay as they are. Returns how many
 * icons were added.
 */
export function pullLibrary(kv: KV, remote: Library): number {
  const id = remote.id!
  const known = readIndex(kv).libs.some((l) => l.id === id)
  const local = known ? readLibrary(kv, id) : null
  const drawn = local ? local.icons.filter((i) => !isBlank(i)) : []
  if (!local || !drawn.length) {
    writeLibrary(kv, { ...remote, id, name: local?.name && local.name !== 'Untitled library' ? local.name : remote.name })
    return remote.icons.length
  }
  const have = new Set(drawn.map((i) => i.id))
  const missing = remote.icons.filter((i) => !have.has(i.id))
  if (!missing.length) return 0
  const tagColors = { ...remote.tagColors, ...local.tagColors }
  writeLibrary(kv, {
    ...local,
    icons: [...drawn, ...missing],
    style: local.style ?? remote.style,
    ...(Object.keys(tagColors).length ? { tagColors } : {}),
  })
  return missing.length
}

/**
 * Copy a theme into another library in this browser, under a new id. A name already used there
 * gets "(from …)" added. Returns the name it was saved under.
 */
export function copyThemeTo(kv: KV, targetId: string, theme: Theme, fromName: string): string {
  const target = readLibrary(kv, targetId)
  const own = target.style?.themes ?? []
  const name = own.some((t) => t.name.toLowerCase() === theme.name.toLowerCase()) ? `${theme.name} (from ${fromName})` : theme.name
  writeLibrary(kv, { ...target, style: { ...target.style, themes: [...own, { ...structuredClone(theme), id: newThemeId(), name }] } })
  return name
}
