import { restyleIcon, LOOK_FIELDS } from './look'
import { findRepeat, lookAlike, normName, type Repeat } from './repeats'
import { shapesFor, styleSizes, uid, withStyleSizes, type Icon, type Library, type LibraryStyle } from './model'

/**
 * Moving icons between libraries: pasted, or sent with Copy to library and Move to library.
 * Each one is checked against the target for repeats, gets a fresh id, and can take on the
 * target's look or keep its own.
 */

/** Icons on their way, and the library they came from. */
export type Incoming = { icons: Icon[]; from: { id: string; name: string; style?: LibraryStyle } }

/** One incoming icon, as the paste dialog shows it. */
export type IncomingRow = { icon: Icon; repeat: Repeat | null; name: string; keep: boolean }

/** A name the target doesn't use yet: "Bell 2", "Bell 3"… */
export function freeName(name: string, target: Library, taken: string[] = []): string {
  const base = name.trim() || 'Untitled'
  const used = new Set([...target.icons.map((i) => normName(i.name)), ...taken.map(normName)])
  if (!used.has(normName(base))) return base
  for (let n = 2; ; n++) if (!used.has(normName(`${base} ${n}`))) return `${base} ${n}`
}

/** Each incoming icon checked against the target, by name and by look. A clash gets a free name to offer. */
export function checkIncoming(icons: Icon[], target: Library): IncomingRow[] {
  const taken: string[] = []
  return icons.map((icon) => {
    const v = icon.variants[icon.source]
    const repeat = findRepeat(icon.name, target) ?? (v ? lookAlike(shapesFor(icon, icon.source), icon.source, v.strokeWidth, target) : null)
    const name = repeat?.kind === 'same' ? freeName(icon.name, target, taken) : icon.name
    taken.push(name)
    // A copy that only looks the same is most likely the same icon: left out unless ticked.
    return { icon, repeat, name, keep: repeat?.kind !== 'look' }
  })
}

/** Whether two libraries draw alike, so there's no look to choose between. */
export function sameLook(a?: LibraryStyle, b?: LibraryStyle): boolean {
  const pick = (s?: LibraryStyle) => {
    const sizes = styleSizes(s)
    return JSON.stringify([sizes, sizes.map((n) => s?.strokes?.[n] ?? null), s?.corner ?? null, s?.paint ?? null, s?.padding ?? null, s?.ends ?? 'round', s?.joins ?? 'round'])
  }
  return pick(a) === pick(b)
}

/**
 * The icons ready to add to the target: the ones kept, with their names, fresh ids, any
 * variation links that stay inside the batch, the target's sizes, and its look when asked.
 */
export function prepareIncoming(rows: IncomingRow[], target: Library, matchLook: boolean): { icons: Icon[]; notes: string[] } {
  const kept = rows.filter((r) => r.keep)
  const ids = new Map(kept.map((r) => [r.icon.id, uid()]))
  const notes = new Set<string>()
  const icons = kept.map((r) => {
    const { variantOf, ...rest } = structuredClone(r.icon)
    let icon: Icon = { ...rest, id: ids.get(r.icon.id)!, name: r.name.trim() || r.icon.name || 'Untitled' }
    if (variantOf && ids.has(variantOf)) icon.variantOf = ids.get(variantOf)
    icon = withStyleSizes(icon, target.style)
    if (matchLook) {
      const done = restyleIcon(icon, target.style ?? {}, LOOK_FIELDS)
      icon = done.icon
      for (const n of done.notes) notes.add(`${icon.name}: ${n}`)
    }
    return icon
  })
  return { icons, notes: [...notes] }
}

/** A paste in the library the icons came from: plain copies named "… copy". */
export function duplicates(icons: Icon[], lib: Library): Icon[] {
  const rows = icons.map((icon) => ({ icon, repeat: null, name: freeName(`${icon.name || 'Untitled'} copy`, lib), keep: true }))
  return prepareIncoming(rows, lib, false).icons
}
