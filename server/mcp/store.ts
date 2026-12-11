import { isBlank, slug } from '../../src/core/export'
import { librariesToFile, libraryToFile, parseLibrariesFile } from '../../src/core/libraryFile'
import { newIcon, uid, type Library } from '../../src/core/model'

/**
 * Where the MCP server keeps libraries. One file can hold one library (Home's "Save library
 * file") or several (Export on the Libraries screen); a folder holds one library per file.
 * Every library has an id, so tools can name it.
 */
export type Store = {
  load: () => Library[]
  /** Write one library, adding it if its id is new. */
  save: (lib: Library) => void
  /** The library tools use when none is named, if there is an obvious one. */
  defaultId?: string
  /** Where the libraries are kept on disk, to tell the person what to import. */
  where?: () => string
}

/** Disk access, passed in so tests run without a file system. */
export type Io = {
  exists: (path: string) => boolean
  read: (path: string) => string
  /** Write so a reader never sees half a file. */
  write: (path: string, text: string) => void
  list?: (dir: string) => string[]
}

const DEFAULT_ID = 'default'
const fileText = (libs: Library[]) => (libs.length === 1 ? libraryToFile(keepOne(libs[0])) : librariesToFile(libs.map(keepOne)))
// The app reads a library with no icons as broken, so an emptied one keeps a blank starter.
const keepOne = (lib: Library): Library => (lib.icons.length ? lib : { ...lib, icons: [newIcon()] })

/** The app's empty starter icon is a placeholder, not an icon: tools never see it. */
const placeholder = (i: Library['icons'][number]) => isBlank(i) && (!i.name.trim() || i.name === 'Untitled')
const clean = (lib: Library): Library => ({ ...lib, icons: lib.icons.filter((i) => !placeholder(i)) })

/** Give every library an id: its own, else "default" for a lone one, else one made from its name. */
function withIds(libs: Library[]): Library[] {
  const used = new Set<string>()
  return libs.map((lib, n) => {
    let id = lib.id || (libs.length === 1 ? DEFAULT_ID : slug(lib.name || `library-${n + 1}`))
    while (used.has(id)) id = `${id}-${uid().slice(0, 4)}`
    used.add(id)
    return clean({ ...lib, id })
  })
}

/** One file with one library or several. A missing file starts as an empty "My icons". */
export function fileStore(path: string, io: Io): Store {
  const load = (): Library[] => (io.exists(path) ? withIds(parseLibrariesFile(io.read(path))) : [{ id: DEFAULT_ID, name: 'My icons', icons: [] }])
  const first = load()
  return {
    load,
    save(lib) {
      const libs = load()
      const next = libs.some((l) => l.id === lib.id) ? libs.map((l) => (l.id === lib.id ? lib : l)) : [...libs, lib]
      io.write(path, fileText(next))
    },
    defaultId: first.length === 1 ? first[0].id : first.find((l) => l.id === DEFAULT_ID)?.id,
    where: () => path,
  }
}

/** A folder of library files, one library each. New libraries get a file named after them. */
export function folderStore(dir: string, io: Io): Store {
  const files = () => (io.list?.(dir) ?? []).filter((f) => f.endsWith('.json')).sort()
  const read = () =>
    files().flatMap((f) => {
      try {
        const [lib] = parseLibrariesFile(io.read(`${dir}/${f}`))
        return [{ file: f, lib: clean({ ...lib, id: lib.id || f.replace(/\.json$/, '') }) }]
      } catch {
        return [] // not a library file: leave it alone
      }
    })
  const all = read()
  return {
    load: () => read().map((x) => x.lib),
    save(lib) {
      const known = read().find((x) => x.lib.id === lib.id)
      let file = known?.file
      if (!file) {
        const taken = new Set(files())
        const base = slug(lib.name || lib.id || 'library')
        file = `${base}.json`
        for (let n = 2; taken.has(file); n++) file = `${base}-${n}.json`
      }
      io.write(`${dir}/${file}`, libraryToFile(keepOne(lib)))
    },
    defaultId: all.length === 1 ? all[0].lib.id : all.find((x) => x.lib.id === DEFAULT_ID)?.lib.id,
    where: () => `the files in ${dir}`,
  }
}

/**
 * The library a tool works on: by id or name, else the store's default. Says plainly when the
 * name fits more than one, or when there are several and none was named.
 */
export function pickLibrary(store: Store, key: unknown): Library {
  const libs = store.load()
  const k = typeof key === 'string' ? key.trim() : ''
  if (!k) {
    const lib = libs.find((l) => l.id === store.defaultId) ?? (libs.length === 1 ? libs[0] : undefined)
    if (lib) return lib
    throw new Error(`There are ${libs.length} libraries. Say which with library (an id or name): ${libs.map((l) => `${l.id} (${l.name || 'Untitled'})`).join(', ')}.`)
  }
  const byId = libs.find((l) => l.id === k)
  if (byId) return byId
  const byName = libs.filter((l) => (l.name ?? '').toLowerCase() === k.toLowerCase())
  if (byName.length === 1) return byName[0]
  if (byName.length > 1) throw new Error(`${byName.length} libraries are called "${k}". Use an id instead: ${byName.map((l) => l.id).join(', ')}.`)
  throw new Error(`No library "${k}". list_libraries shows them.`)
}
