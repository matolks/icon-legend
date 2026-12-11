import { shapesFor, type Icon, type Library } from './model'

/**
 * A few finished icons from the library for the model to match: ones sharing a tag first,
 * then the most recently listed, skipping empty and very busy drawings.
 */
export function pickSiblings(lib: Library, size: number, not?: string, tags: string[] = [], n = 3): { name: string; shapes: ReturnType<typeof shapesFor> }[] {
  const ok = (i: Icon) => i.id !== not && i.variants[size] !== undefined
  const drawn = lib.icons.filter(ok).map((i) => ({ i, shapes: shapesFor(i, size) })).filter(({ shapes }) => shapes.length > 0 && shapes.length <= 30)
  const shared = (i: Icon) => (i.tags ?? []).filter((t) => tags.includes(t)).length
  return drawn
    .map((d, order) => ({ ...d, order, score: shared(d.i) }))
    .sort((a, b) => b.score - a.score || a.order - b.order)
    .slice(0, n)
    .map(({ i, shapes }) => ({ name: i.name || 'Untitled', shapes }))
}
