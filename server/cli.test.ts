import process from 'node:process'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { makeRect } from '../src/core/geometry'
import { draw } from './agent'
import { completeJson, ModelError, scriptedModel, type Ask } from './claude'
import { binPlaces, claudeCliModel, cliEnv, codexCliModel, findBin, flatten, pickModel, runCommand, type Run, type RunResult } from './cli'
import { route } from './routes'
import { askTags } from './tags'

/** A stand-in for the command-line tools: answers by command, and records each call. */
function fakeRun(answer: (cmd: string, args: string[], input: string) => Partial<RunResult> | Promise<Partial<RunResult>>) {
  const calls: { cmd: string; args: string[]; input: string; env?: Record<string, string | undefined> }[] = []
  const run: Run = async (cmd, args, opts) => {
    calls.push({ cmd, args, input: opts.input ?? '', env: opts.env })
    return { code: 0, stdout: '', stderr: '', ...(await answer(cmd, args, opts.input ?? '')) }
  }
  return { run, calls }
}

const ask = { system: 'Answer in JSON.', messages: [{ role: 'user' as const, content: 'hi' }] }
const withPicture: Ask = { system: 's', messages: [{ role: 'user', content: [{ type: 'text', text: 'draw' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }, { type: 'text', text: 'Ask: x' }] }] }

describe('picking a backend', () => {
  const tools = (have: string[]) => fakeRun((cmd) => ({ code: have.includes(cmd) ? 0 : 127 }))

  it('uses an API key first', async () => {
    const p = await pickModel({ ANTHROPIC_API_KEY: 'sk-test' }, tools(['claude', 'codex']).run)
    expect(p.backend).toBe('api')
  })
  it('falls back to Claude Code, then Codex', async () => {
    expect((await pickModel({}, tools(['claude', 'codex']).run)).backend).toBe('claude')
    expect((await pickModel({}, tools(['codex']).run)).backend).toBe('codex')
  })
  it('says what to do when there is nothing', async () => {
    const p = await pickModel({}, tools([]).run)
    expect(p.model).toBeNull()
    expect(p.why).toMatch(/No API key/)
  })
  it('lets ICON_AGENT_BACKEND choose, even over a key', async () => {
    expect((await pickModel({ ANTHROPIC_API_KEY: 'sk-test', ICON_AGENT_BACKEND: 'codex' }, tools(['claude', 'codex']).run)).backend).toBe('codex')
    expect((await pickModel({ ICON_AGENT_BACKEND: 'claude' }, tools([]).run)).why).toMatch(/isn’t installed/)
    expect((await pickModel({ ICON_AGENT_BACKEND: 'gpt' }, tools([]).run)).why).toMatch(/Use api, claude or codex/)
  })
})

describe('Claude Code backend', () => {
  it('runs print mode with our system prompt, without the API key, and reads the result', async () => {
    const f = fakeRun(() => ({ stdout: JSON.stringify({ type: 'result', is_error: false, result: '{"ops":[]}', usage: { input_tokens: 12, output_tokens: 3 } }) }))
    const m = claudeCliModel({ run: f.run, env: { ANTHROPIC_API_KEY: 'sk-secret', PATH: '/bin' } })
    const r = await m.complete(ask)
    expect(r.text).toBe('{"ops":[]}')
    expect(r.usage.input).toBe(12)
    expect(f.calls[0].args).toEqual(['-p', '--output-format', 'json', '--system-prompt', 'Answer in JSON.'])
    expect(f.calls[0].input).toBe('hi')
    expect(f.calls[0].env?.ANTHROPIC_API_KEY).toBeUndefined()
    expect(f.calls[0].env?.PATH).toBe('/bin')
    expect(m.images).toBe(true)
  })
  it('sends pictures as stream JSON and reads the result line', async () => {
    const out = [JSON.stringify({ type: 'system', subtype: 'init' }), JSON.stringify({ type: 'result', is_error: false, result: '{"ops":[]}', usage: { input_tokens: 5 } })].join('\n')
    const f = fakeRun(() => ({ stdout: out }))
    const r = await claudeCliModel({ run: f.run }).complete(withPicture)
    expect(r.text).toBe('{"ops":[]}')
    expect(f.calls[0].args).toEqual(expect.arrayContaining(['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose']))
    const msg = JSON.parse(f.calls[0].input!) as { type: string; message: { content: { type: string; text?: string }[] } }
    expect(msg.type).toBe('user')
    expect(msg.message.content.map((b) => b.type)).toEqual(['text', 'image', 'text'])
    expect(msg.message.content[0].text).toContain('draw')
  })
  it('explains a missing sign-in or tool', async () => {
    await expect(claudeCliModel({ run: fakeRun(() => ({ code: 1, stderr: 'Invalid API key · Please run /login' })).run }).complete(ask)).rejects.toThrow(/log in/)
    await expect(claudeCliModel({ run: fakeRun(() => ({ code: 127 })).run }).complete(ask)).rejects.toThrow(/isn’t installed/)
    await expect(claudeCliModel({ run: fakeRun(() => ({ code: 1, stdout: '{"is_error":true,"result":"Credit balance is too low"}' })).run }).complete(ask)).rejects.toThrow(/Credit balance/)
  })
})

describe('Codex backend', () => {
  it('runs exec read-only and reads the last message back from its file', async () => {
    const { writeFile } = await import('node:fs/promises')
    const f = fakeRun(async (_cmd, args) => {
      await writeFile(args[args.indexOf('--output-last-message') + 1], '{"ops":[]}')
      return { code: 0 }
    })
    const m = codexCliModel({ run: f.run, env: { OPENAI_API_KEY: 'x' } })
    expect((await m.complete(ask)).text).toBe('{"ops":[]}')
    expect(f.calls[0].args).toEqual(expect.arrayContaining(['exec', '--sandbox', 'read-only', '-']))
    // No system prompt flag: the instructions go first in the prompt.
    expect(f.calls[0].input).toMatch(/^<instructions>\nAnswer in JSON\./)
    expect(f.calls[0].env?.OPENAI_API_KEY).toBeUndefined()
  })
  it('attaches pictures as image files and names them in the prompt', async () => {
    const { readFile, writeFile } = await import('node:fs/promises')
    let png = 0
    const f = fakeRun(async (_cmd, args) => {
      const img = args.find((a) => a.startsWith('--image='))!.slice('--image='.length)
      png = (await readFile(img)).length
      await writeFile(args[args.indexOf('--output-last-message') + 1], '{"ops":[]}')
      return { code: 0 }
    })
    expect((await codexCliModel({ run: f.run }).complete(withPicture)).text).toBe('{"ops":[]}')
    expect(png).toBe(3)
    expect(f.calls[0].input).toContain('[picture 1, attached as image 1]')
    expect(f.calls[0].args.at(-1)).toBe('-')
  })
  it('asks again in text when this Codex takes no images', async () => {
    const { writeFile } = await import('node:fs/promises')
    const f = fakeRun(async (_cmd, args) => {
      if (args.some((a) => a.startsWith('--image='))) return { code: 2, stderr: "error: unexpected argument '--image' found" }
      await writeFile(args[args.indexOf('--output-last-message') + 1], '{"ops":[]}')
      return { code: 0 }
    })
    expect((await codexCliModel({ run: f.run }).complete(withPicture)).text).toBe('{"ops":[]}')
    expect(f.calls).toHaveLength(2)
    expect(f.calls[1].input).toContain('[picture left out]')
  })
  it('says when it gave no answer', async () => {
    await expect(codexCliModel({ run: fakeRun(() => ({ code: 1, stderr: 'Not logged in' })).run }).complete(ask)).rejects.toThrow(/codex login/)
  })
})

describe('text-only backends', () => {
  it('flatten writes the turns out and leaves pictures out', () => {
    const t = flatten(
      {
        system: 's',
        messages: [
          { role: 'user', content: [{ type: 'text', text: 'draw' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } }] },
          { role: 'assistant', content: '{"ops":[]}' },
          { role: 'user', content: 'fix it' },
        ],
      },
      false,
    )
    expect(t).toContain('<user>\ndraw\n\n[picture left out]')
    expect(t).toContain('<assistant>\n{"ops":[]}')
    expect(t).not.toContain('AAAA')
  })
  it('draw sends no picture to a model without images', async () => {
    const m = scriptedModel(['{"ops":[]}'])
    m.images = false
    await draw({ shapes: [{ ...makeRect({ x: 4, y: 4, w: 8, h: 8 }, 0), id: 'a' }], size: 16, strokeWidth: 1, ask: 'x' }, m, (b) => deflateSync(b))
    const blocks = m.asks[0].messages[0].content as { type: string }[]
    expect(blocks.some((b) => b.type === 'image')).toBe(false)
  })
  it('cliEnv drops every model key', () => {
    expect(cliEnv({ ANTHROPIC_API_KEY: 'a', ANTHROPIC_AUTH_TOKEN: 'b', OPENAI_API_KEY: 'c', HOME: '/h' })).toEqual({ HOME: '/h' })
  })
})

describe('bad JSON gets one retry', () => {
  it('completeJson retries once with the reason, then gives up', async () => {
    const m = scriptedModel(['Sure! Here you go.', '{"ok":true}'])
    const r = await completeJson(m, ask, (t) => JSON.parse(t) as { ok: boolean })
    expect(r.value.ok).toBe(true)
    expect(String(m.asks[1].messages.at(-1)?.content)).toMatch(/only the JSON object/)
    const twice = scriptedModel(['nope', 'still nope'])
    await expect(completeJson(twice, ask, (t) => JSON.parse(t))).rejects.toBeInstanceOf(ModelError)
  })
  it('draw retries a non-JSON reply in the same round', async () => {
    const m = scriptedModel(['I would move it left.', '{"note":"moved","ops":[]}'])
    const d = await draw({ shapes: [], size: 16, strokeWidth: 1, ask: 'x', rounds: 1 }, m, (b) => deflateSync(b))
    expect(d.errors).toEqual([])
    expect(d.note).toBe('moved')
    expect(m.asks).toHaveLength(2)
  })
  it('tags retry a non-JSON reply', async () => {
    const m = scriptedModel(['Here are some tags: weather', '{"note":"ok","adds":[{"id":"a","tags":["weather"]}]}'])
    const r = await askTags({ icons: [{ id: 'a', name: 'Sun' }], mode: 'suggest' }, m)
    expect(r.plan.adds?.[0].tags).toEqual(['weather'])
  })
})

describe('health', () => {
  it('reports the backend', async () => {
    const m = scriptedModel([])
    const r = await route('GET', '/api/health', undefined, { model: m, backend: 'claude', deflate: (b) => b })
    expect(r.body).toMatchObject({ ready: true, backend: 'claude' })
    const none = await route('GET', '/api/health', undefined, { model: null, backend: null, whyNoModel: 'nothing', deflate: (b) => b })
    expect(none.body).toMatchObject({ ready: false, backend: null, why: 'nothing' })
  })
})

describe('runCommand', () => {
  it('runs a real command, feeds stdin and collects stdout', async () => {
    const r = await runCommand(process.execPath, ['-e', 'process.stdin.on("data", d => process.stdout.write(String(d).toUpperCase()))'], { input: 'hello' })
    expect(r).toMatchObject({ code: 0, stdout: 'HELLO' })
  })
  it('reports a missing command as 127', async () => {
    expect((await runCommand('icon-legend-no-such-tool', [], {})).code).toBe(127)
  })
})

describe('finding a CLI', () => {
  it('looks on PATH first, then where installers put it', () => {
    const mac = binPlaces('codex', '/Users/v', 'darwin')
    expect(mac[0]).toBe('codex')
    expect(mac).toContain('/Applications/Codex.app/Contents/Resources/codex')
    expect(mac).toContain('/opt/homebrew/bin/codex')
    expect(binPlaces('claude', '/home/v', 'linux')).toContain('/home/v/.claude/local/claude')
    expect(binPlaces('codex', 'C:/Users/v', 'win32')).toEqual(['codex'])
  })

  it('returns the first place that answers, and only tries a path set in .env', async () => {
    const { run, calls } = fakeRun((cmd) => ({ code: cmd === '/opt/homebrew/bin/codex' ? 0 : 127 }))
    expect(await findBin(run, 'codex', '/Users/v', 'darwin')).toBe('/opt/homebrew/bin/codex')
    expect(calls[0].cmd).toBe('codex')
    expect(await findBin(run, 'codex', '/Users/v', 'darwin', '/x/codex')).toBeNull()
    expect(calls.at(-1)?.cmd).toBe('/x/codex')
  })
})

describe('choosing the backend from the app', () => {
  it('passes the pick to the helper and its reason back', async () => {
    const deps = { model: null, deflate: (b: Uint8Array) => b, setBackend: async (b: unknown) => (b === 'codex' ? { ok: true, message: 'Drawing with Codex.' } : { ok: false, message: 'Codex was picked, but it isn’t installed.' }) }
    expect((await route('POST', '/api/backend', { backend: 'codex' }, deps)).body).toMatchObject({ message: 'Drawing with Codex.' })
    const bad = await route('POST', '/api/backend', { backend: 'claude' }, deps)
    expect(bad.status).toBe(400)
    expect((await route('POST', '/api/backend', { backend: 'codex' }, { model: null, deflate: (b) => b })).status).toBe(404)
  })

  it('sets a model only through the helper', async () => {
    const deps = { model: null, deflate: (b: Uint8Array) => b, setModel: async (b: unknown, m: unknown) => ({ ok: b === 'claude' && m === 'sonnet', message: 'x' }) }
    expect((await route('POST', '/api/model', { backend: 'claude', model: 'sonnet' }, deps)).status).toBe(200)
    expect((await route('POST', '/api/model', { backend: 'claude', model: '--bad' }, deps)).status).toBe(400)
    expect((await route('POST', '/api/model', { backend: 'claude', model: 'sonnet' }, { model: null, deflate: (b) => b })).status).toBe(404)
  })

  it('passes the Claude Code model as --model', async () => {
    const calls: string[][] = []
    const run: Run = async (cmd, args) => {
      calls.push([cmd, ...args])
      return { code: 0, stdout: JSON.stringify({ result: 'ok' }), stderr: '' } as RunResult
    }
    const p = await pickModel({ ICON_AGENT_BACKEND: 'claude', ICON_AGENT_CLAUDE_MODEL: 'sonnet', ICON_AGENT_MODEL: 'claude-opus-5-5' }, run)
    await p.model!.complete({ system: 'S', messages: [{ role: 'user', content: 'x' }] })
    const ask = calls.find((c) => c.includes('-p'))!
    expect(ask[ask.indexOf('--model') + 1]).toBe('sonnet')
  })

  it('adds to an agent only through the helper', async () => {
    const deps = { model: null, deflate: (b: Uint8Array) => b, addAgent: async (a: unknown) => ({ ok: a === 'claude-code', message: a === 'claude-code' ? 'Added.' : 'No.' }) }
    expect((await route('POST', '/api/agents/add', { agent: 'claude-code' }, deps)).status).toBe(200)
    expect((await route('POST', '/api/agents/add', { agent: 'cursor' }, deps)).status).toBe(400)
  })
})
