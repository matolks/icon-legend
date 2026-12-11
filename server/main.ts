import { createServer, type IncomingMessage } from 'node:http'
import { join } from 'node:path'
import process from 'node:process'
import { deflateSync } from 'node:zlib'
import { PORTS } from '../ports'
import { claudeModel, type Model } from './claude'
import { loadEnv } from './env'
import { route, type Deps } from './routes'

/**
 * The local agent server. It holds the API key (from server/.env) so the browser never
 * sees it, and listens only on 127.0.0.1. The app reaches it through Vite's /api proxy.
 */

const env = loadEnv(join(process.cwd(), 'server', '.env'), process.env)

let model: Model | null = null
let whyNoModel: string | undefined
try {
  model = claudeModel({
    apiKey: env.ANTHROPIC_API_KEY,
    authToken: env.ANTHROPIC_AUTH_TOKEN,
    model: env.ICON_AGENT_MODEL,
    baseUrl: env.ANTHROPIC_BASE_URL,
    fallbacks: env.ICON_AGENT_FALLBACKS !== 'off',
  })
} catch (e) {
  whyNoModel = (e as Error).message
}

const deps: Deps = { model, whyNoModel, deflate: (b) => deflateSync(b) }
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

server.listen(PORTS.agent, '127.0.0.1', () => {
  process.stdout.write(`icon-legend agent on http://127.0.0.1:${PORTS.agent} (${model ? `model ${model.name}` : `not ready: ${whyNoModel}`})\n`)
})
