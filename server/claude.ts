import { DEFAULT_API_MODEL } from './models'

/**
 * The one place the server talks to Claude. Plain fetch against the Messages API, so the
 * repo needs no new package; swapping in @anthropic-ai/sdk later only touches this file.
 *
 * Everything else depends on the `Model` type, so tests drive the agent with a scripted fake
 * and never need a key or the network.
 */

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export type Block =
  | { type: 'text'; text: string; cache_control?: { type: 'ephemeral' } }
  | { type: 'image'; source: { type: 'base64'; media_type: 'image/png'; data: string } }

export type Msg = { role: 'user' | 'assistant'; content: string | Block[] }

export type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number }

export type Ask = { system: string; messages: Msg[]; effort?: Effort; maxTokens?: number }

export type Model = {
  name: string
  /** False for text-only backends (the command-line tools), so callers leave pictures out. */
  images?: boolean
  complete(ask: Ask): Promise<{ text: string; usage: Usage }>
}

/** The nudge after a reply that wasn't the JSON asked for. */
export const ONLY_JSON = (why: string) => `That reply wasn't usable: ${why}. Reply again with only the JSON object described in the instructions, nothing before or after it.`

/**
 * One call whose reply must parse. A reply that doesn't gets one retry, with the reason; a
 * second bad reply throws. Usage covers both calls.
 */
export async function completeJson<T>(model: Model, ask: Ask, parse: (text: string) => T): Promise<{ value: T; text: string; usage: Usage }> {
  const first = await model.complete(ask)
  try {
    return { value: parse(first.text), text: first.text, usage: first.usage }
  } catch (e) {
    const messages: Msg[] = [...ask.messages, { role: 'assistant', content: first.text }, { role: 'user', content: ONLY_JSON((e as Error).message) }]
    const second = await model.complete({ ...ask, messages })
    const usage = addUsage(first.usage, second.usage)
    try {
      return { value: parse(second.text), text: second.text, usage }
    } catch (e2) {
      throw new ModelError(`The reply wasn't usable twice: ${(e2 as Error).message}.`)
    }
  }
}

export class ModelError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message)
  }
}

/** Models that take server-side fallbacks. Others get the request without them. */
const FALLBACKS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5'])
const API_VERSION = '2026-10-21'

type Config = {
  apiKey?: string
  authToken?: string
  model?: string
  baseUrl?: string
  /** Re-run a declined request on another model inside the same call. On by default. */
  fallbacks?: boolean
  fetch?: typeof fetch
}

type ApiResponse = {
  content?: { type: string; text?: string }[]
  stop_reason?: string
  stop_details?: { category?: string | null; explanation?: string } | null
  usage?: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }
  error?: { type?: string; message?: string }
}

export function claudeModel(cfg: Config): Model {
  const name = cfg.model || DEFAULT_API_MODEL
  const doFetch = cfg.fetch ?? fetch
  const url = `${(cfg.baseUrl || 'https://api.anthropic.com').replace(/\/$/, '')}/v1/messages`
  if (!cfg.apiKey && !cfg.authToken) throw new ModelError('No API key. Put ANTHROPIC_API_KEY in server/.env (see server/.env.example).')

  return {
    name,
    async complete({ system, messages, effort = 'low', maxTokens = 16000 }) {
      const headers: Record<string, string> = { 'content-type': 'application/json', 'anthropic-version': API_VERSION }
      if (cfg.apiKey) headers['x-api-key'] = cfg.apiKey
      else headers.authorization = `Bearer ${cfg.authToken}`
      const body: Record<string, unknown> = {
        model: name,
        max_tokens: maxTokens,
        // Thinking is always on for the current models; effort is the dial.
        output_config: { effort },
        // The system prompt (the op language and style rules) is the same on every call, so cache it.
        system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
        messages,
      }
      if (cfg.fallbacks !== false && FALLBACKS.has(name)) {
        headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'
        body.fallbacks = 'default'
      }
      let res: Response
      try {
        res = await doFetch(url, { method: 'POST', headers, body: JSON.stringify(body) })
      } catch (e) {
        throw new ModelError(`Couldn't reach the Claude API: ${(e as Error).message}`)
      }
      const data = (await res.json().catch(() => ({}))) as ApiResponse
      if (!res.ok) throw new ModelError(`Claude API ${res.status}: ${data.error?.message ?? res.statusText}`, res.status)
      if (data.stop_reason === 'refusal') {
        throw new ModelError(`Claude declined this one${data.stop_details?.explanation ? `: ${data.stop_details.explanation}` : '.'}`)
      }
      const text = (data.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('')
      if (data.stop_reason === 'max_tokens') throw new ModelError('The answer ran past the length limit. Try a smaller ask.')
      const u = data.usage ?? {}
      return {
        text,
        usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
      }
    },
  }
}

/** A model that answers from a script, for tests. Records what it was asked. */
export function scriptedModel(replies: (string | ((ask: Ask) => string))[]): Model & { asks: Ask[] } {
  const asks: Ask[] = []
  return {
    name: 'scripted',
    asks,
    async complete(ask) {
      asks.push(ask)
      const next = replies.shift()
      if (next === undefined) throw new ModelError('scripted model ran out of replies')
      return { text: typeof next === 'function' ? next(ask) : next, usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 } }
    },
  }
}

export const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite })
export const NO_USAGE: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
