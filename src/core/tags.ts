import type { Library } from './model'

/**
 * A batch of tag changes the person reviews before anything happens: renames (onto an
 * existing tag merges the two), tags to drop from every icon, and tags to add to some icons.
 * The agent proposes one; the app applies only the parts that were kept.
 */
export type TagPlan = {
  renames?: { from: string; to: string; why?: string }[]
  removes?: { tag: string; why?: string }[]
  adds?: { id: string; tags: string[] }[]
}

const clean = (t: unknown) => (typeof t === 'string' ? t.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 40) : '')

/** Keep only what makes sense for this library: known icons and tags, no empty or self renames. */
export function tidyPlan(plan: TagPlan, lib: Library): TagPlan {
  const tags = new Set(lib.icons.flatMap((i) => i.tags ?? []))
  const ids = new Set(lib.icons.map((i) => i.id))
  const seen = new Set<string>()
  const renames = (plan.renames ?? [])
    .map((r) => ({ ...r, from: String(r.from ?? ''), to: clean(r.to) }))
    .filter((r) => tags.has(r.from) && r.to && r.to !== r.from && !seen.has(r.from) && seen.add(r.from))
  const removes = (plan.removes ?? []).filter((r) => tags.has(r.tag) && !seen.has(r.tag) && seen.add(r.tag))
  const adds = (plan.adds ?? [])
    .filter((a) => ids.has(a.id))
    .map((a) => {
      const has = lib.icons.find((i) => i.id === a.id)!.tags ?? []
      return { id: a.id, tags: [...new Set((a.tags ?? []).map(clean).filter((t) => t && !has.includes(t)))].slice(0, 6) }
    })
    .filter((a) => a.tags.length)
  return { renames, removes, adds }
}

/** Apply a plan in one go: renames first, then removals, then additions. Colours follow renames. */
export function applyTagPlan(lib: Library, plan: TagPlan): Library {
  const rename = new Map((plan.renames ?? []).map((r) => [r.from, r.to]))
  const drop = new Set((plan.removes ?? []).map((r) => r.tag))
  const add = new Map((plan.adds ?? []).map((a) => [a.id, a.tags]))

  const colors = { ...lib.tagColors }
  for (const [from, to] of rename) {
    if (colors[from] && !colors[to]) colors[to] = colors[from]
    delete colors[from]
  }
  for (const t of drop) delete colors[t]

  const icons = lib.icons.map((i) => {
    const before = i.tags ?? []
    const after = [...new Set([...before.map((t) => rename.get(t) ?? t).filter((t) => !drop.has(t)), ...(add.get(i.id) ?? [])])]
    if (after.length === before.length && after.every((t, n) => t === before[n])) return i
    const { tags: _old, ...rest } = i
    return after.length ? { ...rest, tags: after } : rest
  })
  return { ...lib, icons, tagColors: colors }
}

/** How many changes a plan makes, to show on its button. */
export const planSize = (p: TagPlan) => (p.renames?.length ?? 0) + (p.removes?.length ?? 0) + (p.adds ?? []).reduce((n, a) => n + a.tags.length, 0)
