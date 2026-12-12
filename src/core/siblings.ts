import { shapesFor, type Icon, type Library } from './model'

type Sibling = { name: string; shapes: ReturnType<typeof shapesFor>; strokeWidth: number }
const MAX_REFS = 4

/** The library's reference icons that exist, in the order they were marked. */
export function referencesOf(lib: Library): Icon[] {
  const ids = lib.style?.references ?? []
  return ids.map((id) => lib.icons.find((i) => i.id === id)).filter((i): i is Icon => !!i)
}

/** Mark or unmark an icon as a reference. Returns the new list, or null when it's already full. */
export function toggleReference(lib: Library, id: string): string[] | null {
  const now = (lib.style?.references ?? []).filter((r) => lib.icons.some((i) => i.id === r))
  if (now.includes(id)) return now.filter((r) => r !== id)
  return now.length >= MAX_REFS ? null : [...now, id]
}

/** The reference icons that have this size, as the model sees them. */
export function referenceSiblings(lib: Library, size: number, not?: string): Sibling[] {
  return referencesOf(lib)
    .filter((i) => i.id !== not && i.variants[size] !== undefined)
    .map((i) => ({ name: i.name || 'Untitled', shapes: shapesFor(i, size), strokeWidth: i.variants[size].strokeWidth }))
    .filter((r) => r.shapes.length > 0 && r.shapes.length <= 30)
}

/**
 * A few finished icons from the library for the model to match. Reference icons come first,
 * always; then ones sharing a tag, then the most recently listed, skipping empty and very
 * busy drawings. With references there are up to four.
 */
export function pickSiblings(lib: Library, size: number, not?: string, tags: string[] = [], n = 3): Sibling[] {
  const ok = (i: Icon) => i.id !== not && i.variants[size] !== undefined
  const usable = (shapes: Sibling['shapes']) => shapes.length > 0 && shapes.length <= 30
  const refs = referencesOf(lib)
    .filter(ok)
    .map((i) => ({ i, shapes: shapesFor(i, size) }))
    .filter(({ shapes }) => usable(shapes))
  const taken = new Set(refs.map((r) => r.i.id))
  const drawn = lib.icons
    .filter((i) => ok(i) && !taken.has(i.id))
    .map((i) => ({ i, shapes: shapesFor(i, size) }))
    .filter(({ shapes }) => usable(shapes))
  const shared = (i: Icon) => (i.tags ?? []).filter((t) => tags.includes(t)).length
  const rest = drawn
    .map((d, order) => ({ ...d, order, score: shared(d.i) }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
  return [...refs, ...rest]
    .slice(0, Math.max(n, Math.min(refs.length, MAX_REFS)))
    .map(({ i, shapes }) => ({ name: i.name || 'Untitled', shapes, strokeWidth: i.variants[size].strokeWidth }))
}
