import type { Shape } from '../src/core/model'
import { picture, stateText, type Deflate } from './agent'
import { completeJson, type Block, type Model, type Usage } from './claude'

/**
 * Names for an icon's parts, so it can be refined one part at a time: each shape gets one to
 * three plain words for what it draws ("top bun", "lettuce", "handle"). Nothing is applied
 * here; the app shows the names and the person picks which parts to refine.
 */

export const PARTS_SYSTEM = `You name the parts of a small UI icon. Each shape in the drawing is one part. Give each one a name of one to three plain, lower-case words for what it draws, like "top bun", "lettuce", "handle", "left arm". Give two shapes the same name only when they draw the same thing.

Reply with one JSON object and nothing else: {"labels":{"<shape id>":"<name>"}}. Use only the shape ids given.`

export function parseParts(text: string, ids: string[]): Record<string, string> {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('no JSON object in the reply')
  const obj = JSON.parse(text.slice(start, end + 1)) as { labels?: unknown }
  if (!obj.labels || typeof obj.labels !== 'object') throw new Error('"labels" is missing')
  const out: Record<string, string> = {}
  for (const [id, name] of Object.entries(obj.labels as Record<string, unknown>)) {
    if (!ids.includes(id) || typeof name !== 'string') continue
    const clean = name.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 40)
    if (clean) out[id] = clean
  }
  if (!Object.keys(out).length) throw new Error('no usable names for the shapes given')
  return out
}

export async function nameParts(job: { name: string; shapes: Shape[]; size: number; strokeWidth: number }, model: Model, deflate: Deflate): Promise<{ labels: Record<string, string>; usage: Usage }> {
  const shown = job.shapes.filter((s) => !s.hidden)
  const content: Block[] = [{ type: 'text', text: `This is "${job.name}".\n${stateText(shown, job.size, job.strokeWidth, undefined, model.images === false)}` }]
  if (model.images !== false) content.push(picture(shown, job.size, job.strokeWidth, deflate))
  content.push({ type: 'text', text: 'Name each shape by the part of the icon it draws.' })
  const { value, usage } = await completeJson(model, { system: PARTS_SYSTEM, messages: [{ role: 'user', content }], effort: 'low' }, (t) => parseParts(t, shown.map((s) => s.id)))
  return { labels: value, usage }
}
