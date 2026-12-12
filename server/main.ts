import { createServer, type IncomingMessage } from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { deflateSync } from 'node:zlib'
import { PORTS } from '../ports'
import { addAgent, collectAgents } from './agents'
import { BACKENDS, cliEnv, findBin, pickModel, runCommand, type Backend, type Choice } from './cli'
import { loadEnv } from './env'
import { effectiveModels, modelLabel, MODEL_ENV, validModel, type ModelBackend, type ModelPicks } from './models'
import { route, type Deps } from './routes'

/**
 * The local agent server. It holds the API key (from server/.env), or calls your Claude Code
 * or Codex, so the browser never sees a key. It listens only on 127.0.0.1. The app reaches it through Vite's /api proxy.
 */

const env = loadEnv(join(process.cwd(), 'server', '.env'), process.env)

// Which way the buttons draw: ICON_AGENT_BACKEND in server/.env if set, else the choice saved
// from Settings (.icon-legend/helper.json), else auto: an API key, then Claude Code, then Codex.
const NAMES = { api: 'API key', claude: 'Claude Code', codex: 'Codex' }
const home = homedir()
const choiceFile = join(process.cwd(), '.icon-legend', 'helper.json')
const fixed = env.ICON_AGENT_BACKEND ? (env.ICON_AGENT_BACKEND.toLowerCase() as Choice) : null
type Saved = { backend?: string; models?: ModelPicks }
const readSaved = (): Saved => {
  try {
    return JSON.parse(readFileSync(choiceFile, 'utf8')) as Saved
  } catch {
    return {}
  }
}
const writeSaved = (patch: Saved) => {
  try {
    mkdirSync(join(process.cwd(), '.icon-legend'), { recursive: true })
    writeFileSync(choiceFile, JSON.stringify({ ...readSaved(), ...patch }))
  } catch {
    /* not remembered, but in use until the helper stops */
  }
}
const savedChoice = (): Choice => {
  const c = readSaved().backend
  return (BACKENDS as readonly string[]).includes(c ?? '') ? (c as Choice) : 'auto'
}
// The model each way draws with: a line in server/.env wins, else the pick saved from Settings.
let savedModels: ModelPicks = readSaved().models ?? {}
const models = () => effectiveModels(env, savedModels)

// The CLIs, looked for on the PATH and then in their usual install folders.
const bins = { claude: null as string | null, codex: null as string | null }
const findBins = async () => {
  ;[bins.claude, bins.codex] = await Promise.all([
    findBin(runCommand, 'claude', home, process.platform, env.ICON_AGENT_CLAUDE_BIN),
    findBin(runCommand, 'codex', home, process.platform, env.ICON_AGENT_CODEX_BIN),
  ])
  return bins
}

const deps: Deps = { model: null, deflate: (b) => deflateSync(b) }
let choice: Choice = fixed ?? savedChoice()

async function tryPick(next: Choice) {
  await findBins()
  const { models: m } = models()
  return pickModel({
    ...env,
    ICON_AGENT_BACKEND: next === 'auto' ? '' : next,
    ICON_AGENT_CLAUDE_BIN: bins.claude ?? 'claude',
    ICON_AGENT_CODEX_BIN: bins.codex ?? 'codex',
    ICON_AGENT_MODEL: m.api,
    ICON_AGENT_CLAUDE_MODEL: m.claude,
    ICON_AGENT_CODEX_MODEL: m.codex,
  })
}
async function choose(next: Choice, picked?: Awaited<ReturnType<typeof pickModel>>) {
  picked ??= await tryPick(next)
  choice = next
  deps.model = picked.model
  deps.backend = picked.backend
  deps.whyNoModel = picked.why
  return picked
}
await choose(choice)

// Settings > Agents: read-only looks at each agent's MCP config and at who connected.
const agents = () =>
  collectAgents(
    {
      home,
      platform: process.platform,
      env,
      folder: process.cwd(),
      join,
      read: (p) => {
        try {
          return existsSync(p) ? readFileSync(p, 'utf8') : null
        } catch {
          return null
        }
      },
      exists: existsSync,
      installed: async (name) => !!(await findBins())[name],
    },
    deps.model ? (deps.backend ?? null) : null,
  )

// The one write to another app: on a button press, the agent's own `mcp add` command adds Icon Legend.
const add = (id: unknown, fix?: boolean) =>
  addAgent(
    id,
    {
      folder: process.cwd(),
      join,
      exists: existsSync,
      env: { ...env, ICON_AGENT_CLAUDE_BIN: bins.claude ?? undefined, ICON_AGENT_CODEX_BIN: bins.codex ?? undefined },
      run: (cmd, args, opts) => runCommand(cmd, args, { ...opts, env: cliEnv(process.env) }),
    },
    fix,
  )

// The picker on Settings > Agents: switch how the buttons draw, and remember it.
async function setBackend(next: unknown) {
  if (fixed) return { ok: false, message: `ICON_AGENT_BACKEND=${fixed} in server/.env decides this. Remove that line to choose here.` }
  if (!(BACKENDS as readonly string[]).includes(next as string)) return { ok: false, message: `Pick one of ${BACKENDS.join(', ')}.` }
  // A pick that can't draw is refused, and the one in use stays.
  const picked = await tryPick(next as Choice)
  if (!picked.model) return { ok: false, message: picked.why ?? 'Not ready.' }
  await choose(next as Choice, picked)
  writeSaved({ backend: next as string })
  return { ok: true, message: `Drawing with ${NAMES[picked.backend as Backend]}.` }
}

// The model picker on the App buttons card: one model per way of drawing, remembered.
async function setModel(b: unknown, model: unknown) {
  if (b !== 'api' && b !== 'claude' && b !== 'codex') return { ok: false, message: 'Pick api, claude or codex.' }
  const backend = b as ModelBackend
  if (env[MODEL_ENV[backend]]) return { ok: false, message: `${MODEL_ENV[backend]}=${env[MODEL_ENV[backend]]} in server/.env decides this. Remove that line to choose here.` }
  const name = typeof model === 'string' ? model.trim() : model
  if (!validModel(name)) return { ok: false, message: 'That doesn\u2019t look like a model name. Use letters, numbers, dots and dashes, like claude-sonnet-5-5.' }
  savedModels = { ...savedModels, [backend]: name }
  writeSaved({ models: savedModels })
  // In use now? Rebuild it so the next drawing uses the new model.
  if (deps.backend === backend) await choose(choice)
  const label = name ? modelLabel(backend, name) : backend === 'api' ? modelLabel('api', '') : 'its default model'
  return { ok: true, message: `${NAMES[backend]} will draw with ${label}.` }
}

Object.assign(deps, { agents, addAgent: add, setBackend, setModel, choice: () => ({ choice, fixed: !!fixed, ...models() }) })
const LIMIT = 4 * 1024 * 1024

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const parts: Uint8Array[] = []
    let n = 0
    req.on('data', (c) => {
      n += c.length
      if (n > LIMIT) reject(new Error('too big'))
      else parts.push(c)
    })
    req.on('end', () => {
      const all = new Uint8Array(n)
      let o = 0
      for (const p of parts) {
        all.set(p, o)
        o += p.length
      }
      resolve(new TextDecoder().decode(all))
    })
    req.on('error', reject)
  })
}

const server = createServer(async (req, res) => {
  const send = (status: number, body: unknown) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(body))
  }
  const method = req.method ?? 'GET'
  const path = (req.url ?? '/').split('?')[0]
  // Only JSON posts. A page on another site can't send application/json here without a
  // CORS preflight, and this server answers none, so it can't spend your key.
  if (method === 'POST' && !String(req.headers['content-type'] ?? '').startsWith('application/json')) return send(415, { error: 'Send JSON.' })
  let body: unknown = undefined
  if (method === 'POST') {
    try {
      body = JSON.parse(await readBody(req))
    } catch {
      return send(400, { error: 'Bad or oversized JSON.' })
    }
  }
  const out = await route(method, path, body, deps)
  send(out.status, out.body)
})

server.on('error', (e) => {
  process.stderr.write(e.code === 'EADDRINUSE' ? `Port ${PORTS.agent} is taken. The helper may already be running in another terminal.\n` : `${e.message}\n`)
  process.exit(1)
})

server.listen(PORTS.agent, '127.0.0.1', () => {
  const { model, backend, whyNoModel } = deps
  process.stdout.write(`icon-legend agent on http://127.0.0.1:${PORTS.agent} (${model && backend ? (NAMES[backend] === model.name ? model.name : `${NAMES[backend]}, ${model.name}`) : `not ready: ${whyNoModel}`})\n`)
})
