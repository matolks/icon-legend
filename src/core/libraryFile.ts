import { isBlank } from './export'
import type { Icon, Library } from './model'

/** The whole library as a file you can keep, move to another browser or port, and load back. */
export function libraryToFile(lib: Library): string {
  return JSON.stringify({ app: 'icon-legend', version: 1, savedAt: new Date().toISOString(), library: lib }, null, 1)
}

function checkIcon(i: unknown, n: number): Icon {
  const o = i as Partial<Icon>
  const where = `Icon ${n + 1}`
  if (!o || typeof o !== 'object') throw new Error(`${where} isn't an icon.`)
  if (typeof o.id !== 'string' || !o.id) throw new Error(`${where} has no id.`)
  if (typeof o.source !== 'number' || !o.variants || typeof o.variants !== 'object') throw new Error(`${where} (${o.name ?? o.id}) has no drawings.`)
  if (!o.variants[o.source]) throw new Error(`${where} (${o.name ?? o.id}) is missing its ${o.source} px drawing.`)
  return { ...o, name: typeof o.name === 'string' ? o.name : '' } as Icon
}

/**
 * Read a library file. Takes the app's own export, a bare library, or the raw text of the
 * `icon-legend.library.v1` localStorage key. Throws with a readable message when it can't.
 */
export function parseLibraryFile(text: string): Library {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('That file isn’t JSON.')
  }
  const lib = ((data as { library?: unknown })?.library ?? data) as Partial<Library>
  if (!lib || !Array.isArray(lib.icons)) throw new Error('No icons in that file.')
  if (!lib.icons.length) throw new Error('That library is empty.')
  const icons = lib.icons.map(checkIcon)
  const out: Library = { icons }
  if (lib.tagColors && typeof lib.tagColors === 'object') out.tagColors = lib.tagColors
  if (typeof lib.name === 'string' && lib.name.trim()) out.name = lib.name
  if (lib.style && typeof lib.style === 'object') out.style = lib.style
  if (typeof lib.id === 'string' && lib.id) out.id = lib.id
  return out
}

/** Several libraries in one file, for moving a whole browser's worth at once. */
export function librariesToFile(libs: Library[]): string {
  return JSON.stringify({ app: 'icon-legend', version: 1, savedAt: new Date().toISOString(), libraries: libs }, null, 1)
}

/**
 * Read a file of one library or several. Each library is checked on its own, so a message
 * says which one is broken.
 */
export function parseLibrariesFile(text: string): Library[] {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('That file isn’t JSON.')
  }
  const many = (data as { libraries?: unknown })?.libraries
  if (!Array.isArray(many)) return [parseLibraryFile(text)]
  if (!many.length) throw new Error('No libraries in that file.')
  return many.map((lib, n) => {
    try {
      return parseLibraryFile(JSON.stringify(lib))
    } catch (e) {
      const name = (lib as { name?: unknown })?.name
      throw new Error(`${typeof name === 'string' && name ? `“${name}”` : `Library ${n + 1}`}: ${(e as Error).message}`)
    }
  })
}

/**
 * Bring a file's icons into the current library. Icons with the same id are replaced by the
 * file's copy, new ones go on top, and the empty starter icon a fresh library opens with is
 * dropped. Tag colours from the file fill in, without overriding ones picked here.
 */
export function mergeLibraries(current: Library, incoming: Library, replace = true): { library: Library; added: number; replaced: number } {
  if (!replace) {
    // Only bring in icons that aren't here yet; the ones already here stay as they are.
    const have = new Set(current.icons.map((i) => i.id))
    incoming = { ...incoming, icons: incoming.icons.filter((i) => !have.has(i.id)) }
  }
  const inIds = new Set(incoming.icons.map((i) => i.id))
  const kept = current.icons.filter((i) => !inIds.has(i.id) && !isBlank(i))
  const replaced = current.icons.filter((i) => inIds.has(i.id)).length
  const tagColors = { ...incoming.tagColors, ...current.tagColors }
  return {
    library: { ...current, icons: [...incoming.icons, ...kept], ...(Object.keys(tagColors).length ? { tagColors } : {}) },
    added: incoming.icons.length - replaced,
    replaced,
  }
}
