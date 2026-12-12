import type { Shape } from '../src/core/model'
import { draw, type Draft } from './agent'
import { ModelError, type Model } from './claude'
import { makeVersions, refineSet, refineVersions, type SetIcon, type StyleIcon } from './regen'
import type { IconPaint, RefineLevel } from '../src/core/paint'
import { askTags, type TagIcon } from './tags'
import { nameParts } from './parts'
import type { StyleBar } from './gate'
import { MEASURES, type Measure } from '../src/core/fingerprint'

/**
 * The agent's HTTP routes as plain functions, so tests call them without a socket.
 * Every route takes and returns JSON.
 */

export type Deps = { model: Model | null; backend?: 'api' | 'claude' | 'codex' | null; whyNoModel?: string; deflate: (b: Uint8Array) => Uint8Array; agents?: () => Promise<unknown>; addAgent?: (id: unknown, fix?: boolean) => Promise<{ ok: boolean; message: string }>
  setBackend?: (b: unknown) => Promise<{ ok: boolean; message: string }>
  setModel?: (backend: unknown, model: unknown) => Promise<{ ok: boolean; message: string }>
  choice?: () => { choice: string; fixed: boolean; models?: Record<string, string>; modelFixed?: Record<string, boolean> }
}

export type Reply = { status: number; body: unknown }

const ok = (body: unknown): Reply => ({ status: 200, body })
const fail = (status: number, error: string): Reply => ({ status, body: { error } })

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const paintOf = (v: unknown): IconPaint | undefined => (v === 'filled' || v === 'outline' ? v : undefined)
const isShapes = (v: unknown): v is Shape[] => Array.isArray(v) && v.every((s) => s && typeof s === 'object' && typeof (s as Shape).id === 'string' && Array.isArray((s as Shape).contours))

type EditBody = { shapes: unknown; size: unknown; strokeWidth: unknown; selection?: unknown; prompt: unknown; paint?: unknown }

async function edit(body: EditBody, deps: Deps): Promise<Reply> {
  if (!deps.model) return fail(503, deps.whyNoModel ?? 'No model set up.')
  if (!isShapes(body.shapes) || !isNum(body.size) || !isNum(body.strokeWidth)) return fail(400, 'Send shapes, size and strokeWidth.')
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt) return fail(400, 'Say what to change.')
  if (prompt.length > 2000) return fail(400, 'Keep the ask under 2000 characters.')
  const selection = Array.isArray(body.selection) ? body.selection.filter((x): x is string => typeof x === 'string') : []
  const draft: Draft = await draw({ shapes: body.shapes, size: body.size, strokeWidth: body.strokeWidth, only: selection, ask: prompt, paint: paintOf(body.paint) }, deps.model, deps.deflate)
  return ok(draft)
}

type TagBody = { icons?: unknown; mode?: unknown; ids?: unknown; hint?: unknown }

async function tags(body: TagBody, deps: Deps): Promise<Reply> {
  if (!deps.model) return fail(503, deps.whyNoModel ?? 'No model set up.')
  const icons = Array.isArray(body.icons)
    ? body.icons.filter((i): i is TagIcon => !!i && typeof i === 'object' && typeof (i as TagIcon).id === 'string' && typeof (i as TagIcon).name === 'string')
    : []
  if (!icons.length) return fail(400, 'Send the icons, with ids and names.')
  if (icons.length > 1500) return fail(400, 'That is more icons than one ask can take (1500).')
  const mode = body.mode === 'tidy' ? 'tidy' : 'suggest'
  const ids = Array.isArray(body.ids) ? body.ids.filter((x): x is string => typeof x === 'string') : undefined
  const hint = typeof body.hint === 'string' ? body.hint.slice(0, 500) : undefined
  return ok(await askTags({ icons, mode, ids, hint }, deps.model))
}

type MakeBody = { name?: unknown; size?: unknown; strokeWidth?: unknown; ask?: unknown; current?: unknown; siblings?: unknown; count?: unknown; sketch?: unknown; paint?: unknown; style?: unknown }

const numbers = (v: unknown, lo: number, hi: number): Record<string, number> | undefined => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const out: Record<string, number> = {}
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) if (MEASURES.includes(k as Measure) && isNum(x)) out[k] = Math.max(lo, Math.min(hi, x))
  return out
}

/** The library's fingerprint and bar, and what the person's picks taught, as the app sends them. Anything malformed is dropped. */
export function styleBarOf(v: unknown): StyleBar | undefined {
  if (!v || typeof v !== 'object') return undefined
  const o = v as Record<string, unknown>
  const f = o.fingerprint as Record<string, unknown> | undefined
  const mid = numbers(f?.mid, -1e6, 1e6)
  const spread = numbers(f?.spread, 1e-6, 1e6)
  const out: StyleBar = {}
  if (f && isNum(f.n) && mid && spread) out.fingerprint = { n: f.n, mid, spread }
  if (isNum(o.bar)) out.bar = Math.max(0, Math.min(100, o.bar))
  const weights = numbers(o.weights, 0, 3)
  if (weights) out.weights = weights
  if (typeof o.taste === 'string' && o.taste.trim()) out.taste = o.taste.trim().slice(0, 400)
  const near = Array.isArray(o.closest) ? o.closest.filter((s): s is StyleIcon => !!s && typeof s === 'object' && typeof (s as StyleIcon).name === 'string' && isShapes((s as StyleIcon).shapes)).slice(0, 3) : []
  if (near.length) out.closest = near.map((s) => ({ name: s.name, shapes: s.shapes, ...(isNum(s.strokeWidth) ? { strokeWidth: s.strokeWidth } : {}) }))
  return Object.keys(out).length ? out : undefined
}

async function make(body: MakeBody, deps: Deps): Promise<Reply> {
  if (!deps.model) return fail(503, deps.whyNoModel ?? 'No model set up.')
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : ''
  if (!name) return fail(400, 'Say what the icon is.')
  if (!isNum(body.size) || !isNum(body.strokeWidth)) return fail(400, 'Send size and strokeWidth.')
  const siblings = siblingsOf(body.siblings)
  const made = await makeVersions(
    {
      name,
      size: body.size,
      strokeWidth: body.strokeWidth,
      ask: typeof body.ask === 'string' ? body.ask.slice(0, 1000) : undefined,
      current: isShapes(body.current) ? body.current : undefined,
      siblings,
      count: isNum(body.count) ? body.count : 3,
      sketch: body.sketch === true,
      paint: paintOf(body.paint),
      style: styleBarOf(body.style),
    },
    deps.model,
    deps.deflate,
  )
  return ok(made)
}

const siblingsOf = (v: unknown): StyleIcon[] =>
  Array.isArray(v)
    ? v
        .filter((s): s is StyleIcon => !!s && typeof s === 'object' && typeof (s as StyleIcon).name === 'string' && isShapes((s as StyleIcon).shapes))
        .slice(0, 4)
        .map((s) => ({ name: s.name, shapes: s.shapes, ...(isNum(s.strokeWidth) ? { strokeWidth: s.strokeWidth } : {}) }))
    : []

type RefineBody = MakeBody & { shapes?: unknown; level?: unknown; parts?: unknown }

const idsOf = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 30) : undefined)

async function refine(body: RefineBody, deps: Deps): Promise<Reply> {
  if (!deps.model) return fail(503, deps.whyNoModel ?? 'No model set up.')
  if (!isShapes(body.shapes) || !isNum(body.size) || !isNum(body.strokeWidth)) return fail(400, 'Send shapes, size and strokeWidth.')
  const level: RefineLevel = body.level === 'tidy' || body.level === 'redraw' ? body.level : 'clean'
  const refined = await refineVersions(
    {
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 120) : 'Untitled',
      shapes: body.shapes,
      size: body.size,
      strokeWidth: body.strokeWidth,
      level,
      paint: paintOf(body.paint),
      ask: typeof body.ask === 'string' ? body.ask.slice(0, 1000) : undefined,
      siblings: siblingsOf(body.siblings),
      count: isNum(body.count) ? body.count : 3,
      parts: idsOf(body.parts),
      style: styleBarOf(body.style),
    },
    deps.model,
    deps.deflate,
  )
  return ok(refined)
}

type PartsBody = { name?: unknown; shapes?: unknown; size?: unknown; strokeWidth?: unknown }

/** Plain names for each shape of an icon, so it can be refined part by part. */
async function parts(body: PartsBody, deps: Deps): Promise<Reply> {
  if (!deps.model) return fail(503, deps.whyNoModel ?? 'No model set up.')
  if (!isShapes(body.shapes) || !body.shapes.length || !isNum(body.size) || !isNum(body.strokeWidth)) return fail(400, 'Send shapes, size and strokeWidth.')
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 120) : 'Untitled'
  return ok(await nameParts({ name, shapes: body.shapes, size: body.size, strokeWidth: body.strokeWidth }, deps.model, deps.deflate))
}

type SetBody = { icons?: unknown; size?: unknown; strokeWidth?: unknown; level?: unknown; ask?: unknown; siblings?: unknown; count?: unknown; style?: unknown }

async function refineMany(body: SetBody, deps: Deps): Promise<Reply> {
  if (!deps.model) return fail(503, deps.whyNoModel ?? 'No model set up.')
  if (!isNum(body.size) || !isNum(body.strokeWidth)) return fail(400, 'Send size and strokeWidth.')
  const icons = Array.isArray(body.icons)
    ? body.icons
        .filter((i): i is SetIcon => !!i && typeof i === 'object' && typeof (i as SetIcon).id === 'string' && isShapes((i as SetIcon).shapes))
        .map((i) => ({ id: i.id, name: typeof i.name === 'string' && i.name.trim() ? i.name.trim().slice(0, 120) : 'Untitled', shapes: i.shapes, paint: paintOf(i.paint), strokeWidth: isNum(i.strokeWidth) ? i.strokeWidth : undefined }))
    : []
  if (icons.length < 1) return fail(400, 'Send the icons to refine, with ids and shapes.')
  if (icons.length > 12) return fail(400, 'Refine up to 12 icons at once.')
  const level: RefineLevel = body.level === 'tidy' || body.level === 'redraw' ? body.level : 'clean'
  return ok(
    await refineSet(
      {
        icons,
        size: body.size,
        strokeWidth: body.strokeWidth,
        level,
        ask: typeof body.ask === 'string' ? body.ask.slice(0, 1000) : undefined,
        siblings: siblingsOf(body.siblings),
        count: isNum(body.count) ? body.count : 3,
        style: styleBarOf(body.style),
      },
      deps.model,
      deps.deflate,
    ),
  )
}

export async function route(method: string, path: string, body: unknown, deps: Deps): Promise<Reply> {
  try {
    if (method === 'GET' && path === '/api/health') return ok({ ok: true, ready: !!deps.model, model: deps.model?.name ?? null, backend: deps.model ? (deps.backend ?? null) : null, why: deps.model ? undefined : deps.whyNoModel, ...deps.choice?.() })
    if (method === 'POST' && path === '/api/backend') {
      if (!deps.setBackend) return fail(404, 'No such route.')
      const r = await deps.setBackend((body as { backend?: unknown } | null)?.backend)
      return r.ok ? ok(r) : fail(400, r.message)
    }
    if (method === 'POST' && path === '/api/model') {
      if (!deps.setModel) return fail(404, 'No such route.')
      const b = body as { backend?: unknown; model?: unknown } | null
      const r = await deps.setModel(b?.backend, b?.model)
      return r.ok ? ok(r) : fail(400, r.message)
    }
    if (method === 'GET' && path === '/api/agents') return deps.agents ? ok(await deps.agents()) : fail(404, 'No such route.')
    if (method === 'POST' && path === '/api/agents/add') {
      if (!deps.addAgent) return fail(404, 'No such route.')
      const b = body as { agent?: unknown; fix?: unknown } | null
      const r = await deps.addAgent(b?.agent, b?.fix === true)
      return r.ok ? ok(r) : fail(400, r.message)
    }
    if (method === 'POST' && path === '/api/edit') return await edit((body ?? {}) as EditBody, deps)
    if (method === 'POST' && path === '/api/make') return await make((body ?? {}) as MakeBody, deps)
    if (method === 'POST' && path === '/api/refine') return await refine((body ?? {}) as RefineBody, deps)
    if (method === 'POST' && path === '/api/parts') return await parts((body ?? {}) as PartsBody, deps)
    if (method === 'POST' && path === '/api/refine-many') return await refineMany((body ?? {}) as SetBody, deps)
    if (method === 'POST' && path === '/api/tags') return await tags((body ?? {}) as TagBody, deps)
    return fail(404, 'No such route.')
  } catch (e) {
    if (e instanceof ModelError) return fail(e.status === 429 ? 429 : 502, e.message)
    return fail(500, (e as Error).message || 'Something broke.')
  }
}
