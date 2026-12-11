import { createServer, type IncomingMessage } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { deflateSync } from 'node:zlib'
import { PORTS } from '../ports'
import { collectAgents } from './agents'
import { installed, pickModel, runCommand } from './cli'
import { loadEnv } from './env'
import { route, type Deps } from './routes'

/**
 * The local agent server. It holds the API key (from server/.env), or calls your Claude Code
 * or Codex, so the browser never sees a key. It listens only on 127.0.0.1. The app reaches it through Vite's /api proxy.
 */

const env = loadEnv(join(process.cwd(), 'server', '.env'), process.env)

// An API key in server/.env, else Claude Code, else Codex. ICON_AGENT_BACKEND picks one.
const { model, backend, why: whyNoModel } = await pickModel(env)
const NAMES = { api: 'API key', claude: 'Claude Code', codex: 'Codex' }

// Settings > Agents: read-only looks at each agent's MCP config and at who connected.
const agents = () =>
  collectAgents(
    {
      home: homedir(),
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
      installed: (bin) => installed(runCommand, bin),
    },
    model ? (backend ?? null) : null,
  )

const deps: Deps = { model, backend, whyNoModel, deflate: (b) => deflateSync(b), agents }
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
  process.stdout.write(`icon-legend agent on http://127.0.0.1:${PORTS.agent} (${model && backend ? (NAMES[backend] === model.name ? model.name : `${NAMES[backend]}, ${model.name}`) : `not ready: ${whyNoModel}`})\n`)
})
