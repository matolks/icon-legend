import type { Icon } from '../src/core/model'
import { tidyPlan, type TagPlan } from '../src/core/tags'
import { addUsage, NO_USAGE, type Model, type Usage } from './claude'

/**
 * Tag help from the model: suggestions for icons that need tags, and a one-time tidy of the
 * tag list (spelling, plurals, near-duplicates, tags on one icon only). Both come back as a
 * TagPlan for the person to review; nothing is applied here.
 */

export type TagIcon = { id: string; name: string; tags?: string[] }
export type TagJob = { icons: TagIcon[]; mode: 'suggest' | 'tidy'; ids?: string[]; hint?: string }
export type TagAnswer = { plan: TagPlan; note: string; usage: Usage }

export const TAG_SYSTEM = `You help keep the tags in an icon library tidy and useful. Tags group icons so people can filter the library: by subject (weather, transport), by use (navigation, alerts) or by family (arrows).

Reply with one JSON object and nothing else:
{"note":"<one short sentence for the person>","renames":[{"from":"<existing tag>","to":"<new name>","why":"<few words>"}],"removes":[{"tag":"<existing tag>","why":"<few words>"}],"adds":[{"id":"<icon id>","tags":["<tag>"]}]}
Leave out keys you have nothing for.

Rules:
- Tags are short, lower case, singular nouns or plain phrases: "arrow", "weather", "file type".
- Reuse the library's existing tags wherever one fits. Invent a new tag only when several icons would share it.
- Give each icon one to three tags. Never tag by drawing style (outline, filled) or size.
- When tidying: merge spellings, plurals and near-duplicates by renaming one onto the other; remove only tags that are clearly noise. Don't rename a tag just to restyle it unless its case or plural is inconsistent with the rest.
- Use only icon ids and tags that appear in the input.`

/** The first JSON object in a reply, as a plan. */
export function parseTagReply(text: string): { plan: TagPlan; note: string } {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('no JSON object in the reply')
  const o = JSON.parse(text.slice(start, end + 1)) as TagPlan & { note?: unknown }
  const list = <T>(v: unknown) => (Array.isArray(v) ? (v as T[]).filter((x) => x && typeof x === 'object') : [])
  return { plan: { renames: list(o.renames), removes: list(o.removes), adds: list(o.adds) }, note: typeof o.note === 'string' ? o.note : '' }
}

export async function askTags(job: TagJob, model: Model): Promise<TagAnswer> {
  const lib = { icons: job.icons.map((i) => ({ id: i.id, name: i.name, tags: i.tags, source: 16, variants: {} }) as Icon) }
  const counts = new Map<string, number>()
  for (const i of job.icons) for (const t of i.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1)
  const tagLine = [...counts].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} (${n})`).join(', ') || 'none yet'
  const rows = job.icons.map((i) => `${i.id}\t${i.name || 'Untitled'}\t${(i.tags ?? []).join(', ')}`).join('\n')
  // Suggestions are for the icons named, or every untagged one.
  const targets = job.ids?.length ? job.ids : job.icons.filter((i) => !i.tags?.length).map((i) => i.id)
  const ask = job.mode === 'tidy' ? 'Tidy the tag list: propose renames and removals only, no adds.' : `Suggest tags for these icons only: ${JSON.stringify(targets)}. Adds only, no renames or removals.`
  const text = [`Existing tags with counts: ${tagLine}`, `Icons (id, name, tags):\n${rows}`, job.hint ? `The person adds: ${job.hint}` : '', ask].filter(Boolean).join('\n\n')

  let usage = NO_USAGE
  const reply = await model.complete({ system: TAG_SYSTEM, messages: [{ role: 'user', content: [{ type: 'text', text }] }], effort: 'low' })
  usage = addUsage(usage, reply.usage)
  const { plan, note } = parseTagReply(reply.text)
  const scoped = job.mode === 'tidy' ? { renames: plan.renames, removes: plan.removes } : { adds: plan.adds?.filter((a) => targets.includes(a.id)) }
  return { plan: tidyPlan(scoped, lib), note, usage }
}
