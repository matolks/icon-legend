import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { claudeModel, ModelError, type Ask, type Model, type Msg } from './claude'

/**
 * The helper's other ways to reach a model: the Claude Code or Codex command-line tool, run
 * headless with whatever sign-in it already has. The helper only calls the tool; it never
 * reads or copies the tool's credentials. That sign-in is yours, so this is for your own
 * machine; anyone you share the app with uses their own tool or key.
 */

export type Backend = 'api' | 'claude' | 'codex'
type Env = Record<string, string | undefined>
export type RunResult = { code: number; stdout: string; stderr: string }
export type Run = (cmd: string, args: string[], opts: { input?: string; cwd?: string; env?: Env; timeoutMs?: number }) => Promise<RunResult>

/** Runs a command and collects its output. A missing command comes back as code 127. */
export const runCommand: Run = (cmd, args, { input, cwd, env, timeoutMs = 300_000 }) =>
  new Promise((resolve) => {
    let out = ''
    let err = ''
    const outText = new TextDecoder()
    const errText = new TextDecoder()
    let done = false
    const finish = (r: RunResult) => {
      if (done) return
      done = true
      clearTimeout(timer)
      resolve(r)
    }
    const child = spawn(cmd, args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] })
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      finish({ code: 124, stdout: out, stderr: `${err}\nTimed out after ${Math.round(timeoutMs / 1000)}s.` })
    }, timeoutMs)
    child.stdout.on('data', (c) => (out += typeof c === 'string' ? c : outText.decode(c, { stream: true })))
    child.stderr.on('data', (c) => (err += typeof c === 'string' ? c : errText.decode(c, { stream: true })))
    child.on('error', (e) => finish({ code: e.code === 'ENOENT' ? 127 : 1, stdout: out, stderr: e.message }))
    child.on('close', (code) => finish({ code: code ?? 1, stdout: out, stderr: err }))
    child.stdin.on('error', () => {})
    child.stdin.end(input ?? '')
  })

/** The child's environment without model keys, so a CLI uses its own sign-in and never bills the API key by surprise. */
export function cliEnv(env: Env): Env {
  const out = { ...env }
  delete out.ANTHROPIC_API_KEY
  delete out.ANTHROPIC_AUTH_TOKEN
  delete out.OPENAI_API_KEY
  return out
}

/**
 * The conversation as one prompt. CLIs take text, so pictures are left out (draw() knows not
 * to send them) and earlier turns are written out in order.
 */
export function flatten(ask: Ask, withSystem: boolean): string {
  const text = (m: Msg) => (typeof m.content === 'string' ? m.content : m.content.map((b) => (b.type === 'text' ? b.text : '[picture left out]')).join('\n\n'))
  const parts: string[] = []
  if (withSystem) parts.push(`<instructions>\n${ask.system}\n</instructions>`)
  if (ask.messages.length === 1) parts.push(text(ask.messages[0]))
  else for (const m of ask.messages) parts.push(`<${m.role}>\n${text(m)}\n</${m.role}>`)
  if (ask.messages.length > 1) parts.push('Reply as the assistant to the last user message.')
  return parts.join('\n\n')
}

const short = (s: string) => s.trim().split('\n').slice(-3).join(' ').slice(0, 300)

type CliConfig = { run?: Run; bin?: string; model?: string; env?: Env }

/** Claude Code in print mode: one turn, JSON out, our system prompt in place of its own. */
export function claudeCliModel(cfg: CliConfig = {}): Model {
  const run = cfg.run ?? runCommand
  const bin = cfg.bin || 'claude'
  return {
    name: cfg.model || 'Claude Code',
    images: false,
    async complete(ask) {
      const args = ['-p', '--output-format', 'json', '--system-prompt', ask.system]
      if (cfg.model) args.push('--model', cfg.model)
      const r = await run(bin, args, { input: flatten(ask, false), cwd: tmpdir(), env: cliEnv(cfg.env ?? process.env) })
      if (r.code === 127) throw new ModelError('Claude Code isn’t installed, or isn’t on your PATH.')
      let data: { result?: string; is_error?: boolean; usage?: Record<string, number> } = {}
      try {
        data = JSON.parse(r.stdout) as typeof data
      } catch {
        throw new ModelError(`Claude Code didn’t answer: ${short(r.stderr || r.stdout) || `exit ${r.code}`}. If it isn’t signed in, run claude once and log in.`)
      }
      if (r.code !== 0 || data.is_error) throw new ModelError(`Claude Code said: ${short(data.result || r.stderr) || `exit ${r.code}`}`)
      const u = data.usage ?? {}
      return {
        text: data.result ?? '',
        usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: u.cache_creation_input_tokens ?? 0 },
      }
    },
  }
}

/** Codex in exec mode, read-only, with the last message written to a file we read back. */
export function codexCliModel(cfg: CliConfig = {}): Model {
  const run = cfg.run ?? runCommand
  const bin = cfg.bin || 'codex'
  return {
    name: cfg.model || 'Codex',
    images: false,
    async complete(ask) {
      const dir = await mkdtemp(join(tmpdir(), 'icon-legend-codex-'))
      const outFile = join(dir, 'reply.txt')
      try {
        const args = ['exec', '--skip-git-repo-check', '--sandbox', 'read-only', '--output-last-message', outFile]
        if (cfg.model) args.push('--model', cfg.model)
        args.push('-')
        const r = await run(bin, args, { input: flatten(ask, true), cwd: dir, env: cliEnv(cfg.env ?? process.env) })
        if (r.code === 127) throw new ModelError('Codex isn’t installed, or isn’t on your PATH.')
        const text = await readFile(outFile, 'utf8').catch(() => '')
        if (r.code !== 0 || !text.trim()) throw new ModelError(`Codex didn’t answer: ${short(r.stderr || r.stdout) || `exit ${r.code}`}. If it isn’t signed in, run codex login.`)
        return { text, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    },
  }
}

export type Picked = { model: Model | null; backend: Backend | null; why?: string }

export const installed = async (run: Run, bin: string) => (await run(bin, ['--version'], { timeoutMs: 15_000 }).catch(() => ({ code: 1 }) as RunResult)).code === 0

/**
 * Where a CLI may live when it isn't on the helper's PATH: the usual install folders, and the
 * Claude Code and Codex installers' own. Checked in order; the first that runs wins.
 */
export function binPlaces(name: 'claude' | 'codex', home: string, platform: string): string[] {
  if (platform === 'win32') return [name]
  const common = [`${home}/.local/bin/${name}`, `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`, `${home}/.npm-global/bin/${name}`, `${home}/.bun/bin/${name}`]
  const own = name === 'claude' ? [`${home}/.claude/local/claude`] : platform === 'darwin' ? ['/Applications/Codex.app/Contents/Resources/codex'] : []
  return [name, ...own, ...common]
}

/** The first of a CLI's places that answers --version, or null. A path set in server/.env is the only place tried. */
export async function findBin(run: Run, name: 'claude' | 'codex', home: string, platform: string, given?: string): Promise<string | null> {
  for (const bin of given ? [given] : binPlaces(name, home, platform)) if (await installed(run, bin)) return bin
  return null
}

export const BACKENDS = ['auto', 'api', 'claude', 'codex'] as const
export type Choice = (typeof BACKENDS)[number]

/**
 * Which way the helper reaches a model. ICON_AGENT_BACKEND (api, claude or codex) picks one;
 * otherwise an API key wins, then Claude Code, then Codex, whichever is there.
 */
export async function pickModel(env: Record<string, string>, run: Run = runCommand): Promise<Picked> {
  const want = (env.ICON_AGENT_BACKEND || 'auto').toLowerCase()
  if (!['auto', 'api', 'claude', 'codex'].includes(want)) return { model: null, backend: null, why: `ICON_AGENT_BACKEND is "${env.ICON_AGENT_BACKEND}". Use api, claude or codex, or leave it out.` }

  const api = (): Picked => {
    try {
      const model = claudeModel({ apiKey: env.ANTHROPIC_API_KEY, authToken: env.ANTHROPIC_AUTH_TOKEN, model: env.ICON_AGENT_MODEL, baseUrl: env.ANTHROPIC_BASE_URL, fallbacks: env.ICON_AGENT_FALLBACKS !== 'off' })
      return { model, backend: 'api' }
    } catch (e) {
      return { model: null, backend: null, why: (e as Error).message }
    }
  }
  const claudeBin = env.ICON_AGENT_CLAUDE_BIN || 'claude'
  const codexBin = env.ICON_AGENT_CODEX_BIN || 'codex'
  const claude = (): Picked => ({ model: claudeCliModel({ run, bin: claudeBin, model: env.ICON_AGENT_CLAUDE_MODEL }), backend: 'claude' })
  const codex = (): Picked => ({ model: codexCliModel({ run, bin: codexBin, model: env.ICON_AGENT_CODEX_MODEL }), backend: 'codex' })

  if (want === 'api') return api()
  if (want === 'claude') return (await installed(run, claudeBin)) ? claude() : { model: null, backend: null, why: 'Claude Code was picked, but it isn’t installed, or the claude command can’t be found. Install it from claude.com/claude-code, then check again.' }
  if (want === 'codex') return (await installed(run, codexBin)) ? codex() : { model: null, backend: null, why: 'Codex was picked, but it isn’t installed, or the codex command can’t be found. The Codex app alone isn’t enough: install the CLI with npm i -g @openai/codex, run codex login, then check again.' }

  if (env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN) return api()
  if (await installed(run, claudeBin)) return claude()
  if (await installed(run, codexBin)) return codex()
  return { model: null, backend: null, why: 'No API key in server/.env, and neither Claude Code nor Codex is installed. Add a key, or install and sign in to one of them.' }
}
