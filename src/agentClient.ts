import type { Finding } from './core/checks'
import type { IconPaint, RefineLevel } from './core/paint'
import type { Shape } from './core/model'
import type { TagPlan } from './core/tags'
import type { StyleBar } from './core/taste'

/**
 * Calls to the local agent server (npm run agent), through Vite's /api proxy. The browser
 * never holds the API key; if the server isn't running, every call says how to start it.
 */

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number }
export type Draft = { shapes: Shape[]; note: string; errors: string[]; findings: Finding[]; rounds: number; usage: Usage; overlap?: number; score?: number; why?: string }
export type Health = {
  ready: boolean
  model: string | null
  backend?: 'api' | 'claude' | 'codex' | null
  why?: string
  choice?: 'auto' | 'api' | 'claude' | 'codex'
  fixed?: boolean
  /** The model each way draws with; '' is that tool's own default. */
  models?: Record<'api' | 'claude' | 'codex', string>
  /** Set in server/.env, so not changeable in Settings. */
  modelFixed?: Record<'api' | 'claude' | 'codex', boolean>
}

export const START_HINT = 'Start the helper with npm run agent, or run the app with npm run dev, which starts it too.'

export class AgentError extends Error {}

async function call<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, body === undefined ? { signal } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal })
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e
    throw new AgentError(START_HINT)
  }
  // Vite answers a dead proxy target with a 5xx and an empty or HTML body.
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null
  if (!data) throw new AgentError(START_HINT)
  if (!res.ok) throw new AgentError(data.error ?? `The helper said ${res.status}.`)
  return data
}

export const health = () => call<Health>('/api/health')
export type { AgentsAnswer, AgentStatus } from '../server/agents'
export const agentsStatus = () => call<import('../server/agents').AgentsAnswer>('/api/agents')
/** Pick how the app's buttons draw: auto, api, claude or codex. Remembered by the helper. */
export const setBackend = (backend: string) => call<{ ok: boolean; message: string }>('/api/backend', { backend })
/** Pick the model one way draws with. '' goes back to that tool's default. Remembered by the helper. */
export const setModel = (backend: 'api' | 'claude' | 'codex', model: string) => call<{ ok: boolean; message: string }>('/api/model', { backend, model })
/** Add Icon Legend to Claude Code or Codex with their own mcp add command. fix: remove the old entry first. */
export const addToAgent = (agent: 'claude-code' | 'codex', fix = false) => call<{ ok: boolean; message: string }>('/api/agents/add', { agent, fix })

export type EditAsk = { shapes: Shape[]; size: number; strokeWidth: number; selection: string[]; prompt: string; paint?: IconPaint }
export const askEdit = (ask: EditAsk, signal?: AbortSignal) => call<Draft>('/api/edit', ask, signal)

export const NO_USAGE: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite })

export const usageText = (u: Usage) => {
  const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))
  return `${k(u.input + u.cacheRead + u.cacheWrite)} in · ${k(u.output)} out`
}

export type TagAsk = { icons: { id: string; name: string; tags?: string[] }[]; mode: 'suggest' | 'tidy'; ids?: string[]; hint?: string }
export type TagAnswer = { plan: TagPlan; note: string; usage: Usage }
export const askTags = (ask: TagAsk, signal?: AbortSignal) => call<TagAnswer>('/api/tags', ask, signal)

export type StyleIcon = { name: string; shapes: Shape[]; strokeWidth?: number }
/** One version's verdict from the better-than gate: its style score and why it was held back, if it was. */
export type Verdict = { version: number; score: number; better: boolean; fits: boolean; why: string }
/** sketch: current is a rough sketch to clean up, not a drawing to replace. */
export type MakeAsk = { name: string; size: number; strokeWidth: number; ask?: string; current?: Shape[]; siblings?: StyleIcon[]; count?: number; sketch?: boolean; paint?: IconPaint; style?: StyleBar }
/** held: versions the better-than gate held back, each with its reason in why. */
export type Made = { versions: Draft[]; failed: string[]; usage: Usage; held?: Draft[]; verdicts?: Verdict[]; bar?: number; previousScore?: number; judged?: boolean }
export const askMake = (ask: MakeAsk, signal?: AbortSignal) => call<Made>('/api/make', ask, signal)
/** `parts`: shape ids to refine one at a time while the rest stay put. */
export type RefineAsk = { name: string; shapes: Shape[]; size: number; strokeWidth: number; level: RefineLevel; paint?: IconPaint; ask?: string; siblings?: StyleIcon[]; count?: number; parts?: string[]; style?: StyleBar }
export type Refined = Made & { strayed: number }
export const askRefine = (ask: RefineAsk, signal?: AbortSignal) => call<Refined>('/api/refine', ask, signal)
/** A plain name for each shape ("top bun", "lettuce"), keyed by shape id. */
export const askParts = (ask: { name: string; shapes: Shape[]; size: number; strokeWidth: number }, signal?: AbortSignal) => call<{ labels: Record<string, string>; usage: Usage }>('/api/parts', ask, signal)
/** Several icons refined as one set, each seeing the others, so they come back matching. */
export type SetAsk = { icons: { id: string; name: string; shapes: Shape[]; paint?: IconPaint; strokeWidth?: number }[]; size: number; strokeWidth: number; level: RefineLevel; ask?: string; siblings?: StyleIcon[]; count?: number; style?: StyleBar }
export type SetResult = { id: string; versions: Draft[]; failed: string[]; strayed: number; error?: string; held?: Draft[]; verdicts?: Verdict[] }
export const askRefineMany = (ask: SetAsk, signal?: AbortSignal) => call<{ results: SetResult[]; usage: Usage }>('/api/refine-many', ask, signal)
