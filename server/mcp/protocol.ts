import { callTool, INSTRUCTIONS, PROMPTS, type Store, type Tool } from './tools'

/**
 * Just enough of the Model Context Protocol for a server over stdio: newline-delimited
 * JSON-RPC 2.0 with initialize, ping, tools/list, tools/call, prompts/list and prompts/get. Hand-written so the
 * repo needs no MCP SDK; swap in @modelcontextprotocol/sdk later without touching tools.ts.
 */

export const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

type Rpc = { jsonrpc?: string; id?: string | number | null; method?: string; params?: Record<string, unknown> }
export type Answer = { jsonrpc: '2.0'; id: string | number | null; result?: unknown; error?: { code: number; message: string } }

const reply = (id: Rpc['id'], result: unknown): Answer => ({ jsonrpc: '2.0', id: id ?? null, result })
const error = (id: Rpc['id'], code: number, message: string): Answer => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })

/** Lets the server note which client connected (its own name for itself) and when it listed the tools. */
export type Watch = { client?: (name: string) => void; listed?: () => void }

/** One incoming line to at most one outgoing message. Notifications (no id) get none. */
export function handleLine(line: string, tools: Tool[], store: Store, version: string, watch: Watch = {}): Answer | null {
  let msg: Rpc
  try {
    msg = JSON.parse(line) as Rpc
  } catch {
    return error(null, -32700, 'Parse error')
  }
  if (!msg || typeof msg !== 'object' || typeof msg.method !== 'string') return msg && 'id' in msg ? error(msg.id, -32600, 'Invalid request') : null
  const isNote = msg.id === undefined
  if (isNote) return null // notifications/initialized, cancelled… nothing to say back

  switch (msg.method) {
    case 'initialize': {
      const asked = String(msg.params?.protocolVersion ?? '')
      const who = (msg.params?.clientInfo as { name?: unknown } | undefined)?.name
      if (typeof who === 'string' && who) watch.client?.(who)
      return reply(msg.id, {
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: { listChanged: false }, prompts: { listChanged: false } },
        serverInfo: { name: 'icon-legend', version },
        instructions: INSTRUCTIONS,
      })
    }
    case 'ping':
      return reply(msg.id, {})
    case 'tools/list':
      watch.listed?.()
      return reply(msg.id, { tools: tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })) })
    case 'tools/call': {
      const name = msg.params?.name
      if (typeof name !== 'string') return error(msg.id, -32602, 'tools/call needs a tool name')
      return reply(msg.id, callTool(tools, name, msg.params?.arguments, store))
    }
    case 'prompts/list':
      return reply(msg.id, { prompts: PROMPTS.map(({ name, description }) => ({ name, description })) })
    case 'prompts/get': {
      const p = PROMPTS.find((x) => x.name === msg.params?.name)
      if (!p) return error(msg.id, -32602, `No prompt "${String(msg.params?.name)}"`)
      return reply(msg.id, { description: p.description, messages: [{ role: 'user', content: { type: 'text', text: p.text } }] })
    }
    default:
      return error(msg.id, -32601, `Method not found: ${msg.method}`)
  }
}
