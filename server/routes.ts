import type { Shape } from '../src/core/model'
import { draw, type Draft } from './agent'
import { ModelError, type Model } from './claude'

/**
 * The agent's HTTP routes as plain functions, so tests call them without a socket.
 * Every route takes and returns JSON.
 */

export type Deps = { model: Model | null; whyNoModel?: string; deflate: (b: Uint8Array) => Uint8Array }

export type Reply = { status: number; body: unknown }

const ok = (body: unknown): Reply => ({ status: 200, body })
const fail = (status: number, error: string): Reply => ({ status, body: { error } })

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isShapes = (v: unknown): v is Shape[] => Array.isArray(v) && v.every((s) => s && typeof s === 'object' && typeof (s as Shape).id === 'string' && Array.isArray((s as Shape).contours))

type EditBody = { shapes: unknown; size: unknown; strokeWidth: unknown; selection?: unknown; prompt: unknown }

async function edit(body: EditBody, deps: Deps): Promise<Reply> {
  if (!deps.model) return fail(503, deps.whyNoModel ?? 'No model set up.')
  if (!isShapes(body.shapes) || !isNum(body.size) || !isNum(body.strokeWidth)) return fail(400, 'Send shapes, size and strokeWidth.')
  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
  if (!prompt) return fail(400, 'Say what to change.')
  if (prompt.length > 2000) return fail(400, 'Keep the ask under 2000 characters.')
  const selection = Array.isArray(body.selection) ? body.selection.filter((x): x is string => typeof x === 'string') : []
  const draft: Draft = await draw({ shapes: body.shapes, size: body.size, strokeWidth: body.strokeWidth, only: selection, ask: prompt }, deps.model, deps.deflate)
  return ok(draft)
}

export async function route(method: string, path: string, body: unknown, deps: Deps): Promise<Reply> {
  try {
    if (method === 'GET' && path === '/api/health') return ok({ ok: true, ready: !!deps.model, model: deps.model?.name ?? null, why: deps.model ? undefined : deps.whyNoModel })
    if (method === 'POST' && path === '/api/edit') return await edit((body ?? {}) as EditBody, deps)
    return fail(404, 'No such route.')
  } catch (e) {
    if (e instanceof ModelError) return fail(e.status === 429 ? 429 : 502, e.message)
    return fail(500, (e as Error).message || 'Something broke.')
  }
}
