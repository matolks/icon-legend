import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { makeRect } from '../src/core/geometry'
import { draw, parseReply } from './agent'
import { claudeModel, ModelError, scriptedModel } from './claude'
import { parseEnv } from './env'
import { route, type Deps } from './routes'

const deflate = (b: Uint8Array) => deflateSync(b)
const box = (id: string, x: number, y: number, w: number, h: number) => ({ ...makeRect({ x, y, w, h }, 0), id })

// The asks that draw, leaving out the judge that weighs the versions afterwards.
const drawing = <T extends { system?: string }>(asks: T[]) => asks.filter((a) => !a.system?.startsWith('You judge'))

describe('parseReply', () => {
  it('reads JSON wrapped in prose or a fence', () => {
    const r = parseReply('Sure:\n```json\n{"note":"moved","ops":[{"op":"move","ids":["a"],"dx":1,"dy":0}]}\n```')
    expect(r.note).toBe('moved')
    expect(r.ops).toHaveLength(1)
  })
  it('names what is wrong', () => {
    expect(() => parseReply('no json here')).toThrow(/no JSON/)
    expect(() => parseReply('{"note":"x"}')).toThrow(/ops/)
    expect(() => parseReply('{"ops":[{"ids":[]}]}')).toThrow(/op 1/)
  })
})

describe('draw', () => {
  it('applies one good reply in one round and sends a picture', async () => {
    const m = scriptedModel(['{"note":"wider","ops":[{"op":"fit","ids":["a"],"box":{"x":2,"y":4,"w":12,"h":8}}]}'])
    const d = await draw({ shapes: [box('a', 4, 4, 8, 8)], size: 16, strokeWidth: 1, ask: 'make it wider' }, m, deflate)
    expect(d.rounds).toBe(1)
    expect(d.note).toBe('wider')
    expect(d.errors).toEqual([])
    expect(m.asks).toHaveLength(1)
    const content = m.asks[0].messages[0].content as { type: string }[]
    expect(content.some((b) => b.type === 'image')).toBe(true)
    expect(m.asks[0].effort).toBe('low')
  })

  it('only touches the selection', async () => {
    const m = scriptedModel(['{"ops":[{"op":"delete","ids":["a","b"]}]}', '{"ops":[]}'])
    const d = await draw({ shapes: [box('a', 2, 2, 4, 4), box('b', 8, 8, 4, 4)], size: 16, strokeWidth: 1, only: ['b'], ask: 'remove it' }, m, deflate)
    // The whole op is refused, and the model is told why.
    expect(d.shapes.map((s) => s.id)).toEqual(['a', 'b'])
    expect(d.errors.join()).toMatch(/a is outside the selection/)
  })

  it('shows the model its mistakes and takes the fix', async () => {
    const m = scriptedModel([
      '{"note":"added","ops":[{"op":"add","shape":{"kind":"rect","id":"r","x":10,"y":2,"w":10,"h":4}}]}',
      (ask) => {
        const last = ask.messages[ask.messages.length - 1].content as { type: string; text?: string }[]
        expect(last.some((b) => b.type === 'image')).toBe(true)
        expect(last.map((b) => b.text ?? '').join()).toMatch(/off the canvas/)
        return '{"note":"fixed","ops":[{"op":"move","ids":["r"],"dx":-6,"dy":0}]}'
      },
    ])
    const d = await draw({ shapes: [], size: 16, strokeWidth: 1, ask: 'add a bar' }, m, deflate)
    expect(d.rounds).toBe(2)
    expect(d.note).toBe('fixed')
    expect(d.findings.filter((f) => f.level === 'error')).toEqual([])
  })

  it('stops after the round limit and reports a bad reply', async () => {
    // Each round retries a bad reply once, so two rounds take four bad replies.
    const m = scriptedModel(['nonsense', 'still nonsense', 'more nonsense', 'the last nonsense'])
    const d = await draw({ shapes: [box('a', 4, 4, 8, 8)], size: 16, strokeWidth: 1, ask: 'x', rounds: 2 }, m, deflate)
    expect(d.rounds).toBe(2)
    expect(m.asks).toHaveLength(4)
    expect(d.errors[0]).toMatch(/wasn't usable/)
    expect(d.shapes[0].id).toBe('a')
  })

  it('runs real booleans from ops', async () => {
    const m = scriptedModel(['{"ops":[{"op":"add","shape":{"kind":"circle","id":"hole","cx":8,"cy":8,"r":2}},{"op":"combine","ids":["a","hole"],"how":"subtract","id":"ring"}]}'])
    const d = await draw({ shapes: [box('a', 3, 3, 10, 10)], size: 16, strokeWidth: 1, ask: 'punch a hole' }, m, deflate)
    expect(d.errors).toEqual([])
    expect(d.shapes.map((s) => s.id)).toEqual(['ring'])
  })
})

describe('routes', () => {
  const deps = (replies: string[]): Deps => ({ model: scriptedModel(replies), deflate })
  it('reports health and missing setup', async () => {
    expect((await route('GET', '/api/health', undefined, deps([]))).body).toMatchObject({ ready: true })
    const r = await route('POST', '/api/edit', {}, { model: null, whyNoModel: 'No API key.', deflate })
    expect(r.status).toBe(503)
  })
  it('validates the edit body', async () => {
    expect((await route('POST', '/api/edit', { shapes: [], size: 16, strokeWidth: 1, prompt: ' ' }, deps([]))).status).toBe(400)
    expect((await route('POST', '/api/edit', { shapes: 'x', size: 16, strokeWidth: 1, prompt: 'go' }, deps([]))).status).toBe(400)
  })
  it('turns model failures into a readable error', async () => {
    const r = await route('POST', '/api/edit', { shapes: [], size: 16, strokeWidth: 1, prompt: 'go' }, deps([]))
    expect(r.status).toBe(502)
    expect((r.body as { error: string }).error).toMatch(/ran out/)
  })
})

describe('tag help', () => {
  const icons = [
    { id: 'bell', name: 'Bell', tags: ['alerts'] },
    { id: 'run', name: 'Run', tags: ['sports', 'sport'] },
    { id: 'car', name: 'Car' },
  ]
  it('suggests tags only for the icons asked about, and only adds', async () => {
    const model = scriptedModel(['{"note":"Two ideas.","adds":[{"id":"car","tags":["Transport"]},{"id":"bell","tags":["ui"]}],"renames":[{"from":"sports","to":"sport"}]}'])
    const r = await route('POST', '/api/tags', { icons, mode: 'suggest' }, { model, deflate })
    expect(r.status).toBe(200)
    const body = r.body as { plan: { adds: unknown[]; renames?: unknown[] }; note: string }
    expect(body.plan.adds).toEqual([{ id: 'car', tags: ['transport'] }])
    expect(body.plan.renames).toEqual([])
    expect(model.asks[0].messages[0].content[0]).toMatchObject({ text: expect.stringContaining('["car"]') })
  })
  it('tidies with renames and removals only', async () => {
    const model = scriptedModel(['{"renames":[{"from":"sports","to":"sport","why":"plural"}],"removes":[{"tag":"ghost"}],"adds":[{"id":"car","tags":["x"]}]}'])
    const r = await route('POST', '/api/tags', { icons, mode: 'tidy' }, { model, deflate })
    expect((r.body as { plan: unknown }).plan).toEqual({ renames: [{ from: 'sports', to: 'sport', why: 'plural' }], removes: [], adds: [] })
  })
  it('asks for icons', async () => {
    expect((await route('POST', '/api/tags', { icons: [] }, deps0())).status).toBe(400)
  })
})

const deps0 = (): Deps => ({ model: scriptedModel([]), deflate })

describe('new versions', () => {
  const rect = (x: number) => `{"note":"v","ops":[{"op":"add","shape":{"kind":"rect","x":${x},"y":3,"w":10,"h":10}}]}`
  it('draws three versions on an empty canvas, each told to differ, with siblings as the style', async () => {
    const model = scriptedModel([rect(3), rect(3), rect(3)])
    const sib = { name: 'Bell', shapes: [{ ...makeRect({ x: 2, y: 2, w: 12, h: 12 }), id: 's' }] }
    const r = await route('POST', '/api/make', { name: 'Car', size: 16, strokeWidth: 1, siblings: [sib, { name: 'bad' }], current: [] }, { model, deflate })
    expect(r.status).toBe(200)
    const body = r.body as { versions: { shapes: unknown[] }[]; failed: string[] }
    expect(body.versions).toHaveLength(3)
    expect(body.versions.every((v) => v.shapes.length === 1)).toBe(true)
    const texts = drawing(model.asks).map((a) => JSON.stringify(a.messages[0].content))
    expect(texts.every((t) => t.includes('Bell') && t.includes('Car'))).toBe(true)
    expect(new Set(texts.map((t) => t.match(/version (\d) of 3/)?.[1])).size).toBe(3)
  })
  it('cleans up a sketch, following it instead of starting over', async () => {
    const model = scriptedModel([rect(3), rect(3), rect(3)])
    const sketch = [{ ...makeRect({ x: 2, y: 3, w: 11, h: 9 }), id: 'k' }]
    const r = await route('POST', '/api/make', { name: 'Car', size: 16, strokeWidth: 1, current: sketch, sketch: true }, { model, deflate })
    expect(r.status).toBe(200)
    const texts = drawing(model.asks).map((a) => JSON.stringify(a.messages[0].content))
    expect(texts.every((t) => t.includes('rough sketch') && !t.includes('ideas only'))).toBe(true)
    expect(texts.some((t) => t.includes('Stay as close to the sketch'))).toBe(true)
  })
  it('keeps the versions that worked when one fails', async () => {
    const model = scriptedModel([rect(3), rect(3)])
    const r = await route('POST', '/api/make', { name: 'Car', size: 16, strokeWidth: 1 }, { model, deflate })
    expect((r.body as { versions: unknown[]; failed: string[] }).versions).toHaveLength(2)
    expect((r.body as { failed: string[] }).failed).toHaveLength(1)
  })
  it('needs a name', async () => {
    expect((await route('POST', '/api/make', { size: 16, strokeWidth: 1 }, deps0())).status).toBe(400)
  })
})

describe('claudeModel', () => {
  type Sent = { url: string; headers: Record<string, string>; body: Record<string, unknown> }
  const fake = (status: number, json: unknown, sent: Sent[]) =>
    (async (url: string, init: { headers: Record<string, string>; body: string }) => {
      sent.push({ url, headers: init.headers, body: JSON.parse(init.body) })
      return { ok: status < 300, status, statusText: '', json: async () => json } as Response
    }) as unknown as typeof fetch

  it('sends the key, version, effort, cached system and fallbacks', async () => {
    const sent: Sent[] = []
    const m = claudeModel({ apiKey: 'k', fetch: fake(200, { content: [{ type: 'text', text: 'hi' }], stop_reason: 'end_turn', usage: { input_tokens: 3, output_tokens: 1 } }, sent) })
    const r = await m.complete({ system: 'S', messages: [{ role: 'user', content: 'x' }], effort: 'medium' })
    expect(r.text).toBe('hi')
    expect(sent[0].url).toBe('https://api.anthropic.com/v1/messages')
    expect(sent[0].headers['x-api-key']).toBe('k')
    expect(sent[0].headers['anthropic-version']).toBeTruthy()
    expect(sent[0].headers['anthropic-beta']).toMatch(/server-side-fallback/)
    expect(sent[0].body).toMatchObject({ model: 'claude-opus-5-5', output_config: { effort: 'medium' }, fallbacks: 'default' })
    expect(sent[0].body.thinking).toBeUndefined()
    expect((sent[0].body.system as { cache_control?: unknown }[])[0].cache_control).toEqual({ type: 'ephemeral' })
  })

  it('sends fallbacks only to models that take them', async () => {
    const sent: Sent[] = []
    const m = claudeModel({ apiKey: 'k', model: 'claude-haiku-5-5', fetch: fake(200, { content: [], stop_reason: 'end_turn' }, sent) })
    await m.complete({ system: 'S', messages: [] })
    expect(sent[0].body).toMatchObject({ model: 'claude-haiku-5-5' })
    expect(sent[0].body.fallbacks).toBeUndefined()
    expect(sent[0].headers['anthropic-beta']).toBeUndefined()
  })

  it('can turn fallbacks off', async () => {
    const sent: Sent[] = []
    const m = claudeModel({ apiKey: 'k', fallbacks: false, fetch: fake(200, { content: [], stop_reason: 'end_turn' }, sent) })
    await m.complete({ system: 'S', messages: [] })
    expect(sent[0].headers['anthropic-beta']).toBeUndefined()
    expect(sent[0].body.fallbacks).toBeUndefined()
  })

  it('reports refusals, API errors and a missing key', async () => {
    const m1 = claudeModel({ apiKey: 'k', fetch: fake(200, { content: [], stop_reason: 'refusal', stop_details: { explanation: 'nope' } }, []) })
    await expect(m1.complete({ system: '', messages: [] })).rejects.toThrow(/declined.*nope/)
    const m2 = claudeModel({ apiKey: 'k', fetch: fake(401, { error: { message: 'invalid x-api-key' } }, []) })
    await expect(m2.complete({ system: '', messages: [] })).rejects.toThrow(/401.*invalid/)
    expect(() => claudeModel({})).toThrow(ModelError)
  })
})

describe('parseEnv', () => {
  it('reads keys, quotes and comments', () => {
    expect(parseEnv('# c\nA=1\nexport B="two words"\nC=\'x\'\nbad line\n')).toEqual({ A: '1', B: 'two words', C: 'x' })
  })
})
