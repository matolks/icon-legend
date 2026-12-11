/**
 * Which coding agents have Icon Legend as an MCP server, read from their own config files, and
 * which of them have actually connected. Read-only: nothing here writes to another app's
 * config. Only the mcpServers part of each file is looked at, and only a yes or no leaves it.
 */

export type AgentId = 'claude-code' | 'codex' | 'cursor' | 'claude-desktop'

export type AgentInfo = { id: AgentId; name: string; format: 'json' | 'toml'; where: string }

/** Where each agent keeps its MCP servers, relative to the home folder. */
export function agentFiles(platform: string, env: Record<string, string | undefined>): (AgentInfo & { path: string[] })[] {
  const desktop =
    platform === 'darwin'
      ? ['Library', 'Application Support', 'Claude', 'claude_desktop_config.json']
      : platform === 'win32'
        ? [env.APPDATA ?? '', 'Claude', 'claude_desktop_config.json']
        : ['.config', 'Claude', 'claude_desktop_config.json']
  return [
    { id: 'claude-code', name: 'Claude Code', format: 'json', where: '~/.claude.json', path: ['.claude.json'] },
    { id: 'codex', name: 'Codex', format: 'toml', where: '~/.codex/config.toml', path: env.CODEX_HOME ? [env.CODEX_HOME, 'config.toml'] : ['.codex', 'config.toml'] },
    { id: 'cursor', name: 'Cursor', format: 'json', where: '~/.cursor/mcp.json', path: ['.cursor', 'mcp.json'] },
    { id: 'claude-desktop', name: 'Claude Desktop', format: 'json', where: 'claude_desktop_config.json', path: desktop },
  ]
}

const named = (name: string) => /icon[-_ ]?legend/i.test(name)
const ours = (text: string) => /icon-legend/i.test(text) && /mcp\.mjs/.test(text)

/** Whether a config file lists Icon Legend among its MCP servers. */
export function hasIconLegend(text: string, format: 'json' | 'toml'): boolean {
  if (format === 'toml') {
    // Sections like [mcp_servers.icon-legend] and the lines under them.
    let section = ''
    let body = ''
    const found = (s: string, b: string) => /^mcp_servers\./.test(s) && (named(s) || ours(b))
    for (const line of text.split(/\r?\n/)) {
      const head = line.match(/^\s*\[([^\]]+)\]\s*$/)
      if (head) {
        if (found(section, body)) return true
        section = head[1].replace(/["']/g, '').trim()
        body = ''
      } else body += `${line}\n`
    }
    return found(section, body)
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return false
  }
  // mcpServers can sit at the top or under each project (Claude Code keeps both).
  const walk = (v: unknown, depth: number): boolean => {
    if (!v || typeof v !== 'object' || depth > 4) return false
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (k === 'mcpServers' && x && typeof x === 'object') {
        if (Object.entries(x as Record<string, unknown>).some(([name, s]) => named(name) || ours(JSON.stringify(s ?? '')))) return true
      } else if (walk(x, depth + 1)) return true
    }
    return false
  }
  return walk(data, 0)
}

/** The agent behind an MCP client name, like "claude-code" or "codex-mcp-client". */
export function clientKind(name: string): AgentId | null {
  const n = name.toLowerCase()
  if (n.includes('codex')) return 'codex'
  if (n.includes('cursor')) return 'cursor'
  if (n.includes('claude-code') || n === 'claude code') return 'claude-code'
  if (n.includes('claude')) return 'claude-desktop'
  return null
}

/** Clients the MCP server has seen, by name: when, and whether they listed the tools. */
export type Seen = Record<string, { at: string; tools?: boolean }>

export function noteClient(seen: Seen, name: string, tools: boolean, at: string): Seen {
  const key = name.replace(/[^\w .@/-]/g, '').slice(0, 60) || 'unknown'
  return { ...seen, [key]: { at, tools: tools || seen[key]?.tools } }
}

export function readSeen(text: string | null): Seen {
  try {
    const v = JSON.parse(text ?? '{}')
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Seen) : {}
  } catch {
    return {}
  }
}

export type AgentStatus = { id: AgentId | 'other'; name: string; where?: string; configured: boolean | null; seen?: string; tools?: boolean }

/**
 * One row per agent. configured is null when its config file isn't there (likely not
 * installed). seen and tools come from the MCP server's own note of who connected.
 */
export function agentReport(infos: AgentInfo[], texts: Record<string, string | null>, seen: Seen): AgentStatus[] {
  const rows: AgentStatus[] = infos.map((a) => {
    const text = texts[a.id]
    const clients = Object.entries(seen).filter(([n]) => clientKind(n) === a.id)
    const last = clients.sort((x, y) => y[1].at.localeCompare(x[1].at))[0]
    return {
      id: a.id,
      name: a.name,
      where: a.where,
      configured: text == null ? null : hasIconLegend(text, a.format),
      seen: last?.[1].at,
      tools: clients.some(([, s]) => s.tools) || undefined,
    }
  })
  for (const [name, s] of Object.entries(seen)) if (!clientKind(name)) rows.push({ id: 'other', name, configured: true, seen: s.at, tools: s.tools })
  return rows
}

export type Helper = { using: 'api' | 'claude' | 'codex' | null; key: boolean; claude: boolean; codex: boolean }
export type AgentsAnswer = { folder: string; built: boolean; agents: AgentStatus[]; helper: Helper }

export type AgentsIo = {
  home: string
  platform: string
  env: Record<string, string | undefined>
  folder: string
  join: (...p: string[]) => string
  read: (path: string) => string | null
  exists: (path: string) => boolean
  installed: (bin: string) => Promise<boolean>
}

/** Everything Settings > Agents shows: which agents have Icon Legend, who connected, and what the helper can use. */
export async function collectAgents(io: AgentsIo, using: Helper['using']): Promise<AgentsAnswer> {
  const files = agentFiles(io.platform, io.env)
  const texts: Record<string, string | null> = {}
  for (const f of files) {
    const p = f.path[0]?.startsWith('/') || /^[A-Za-z]:/.test(f.path[0] ?? '') ? io.join(...f.path) : io.join(io.home, ...f.path)
    texts[f.id] = io.read(p)
  }
  const seen = readSeen(io.read(io.join(io.folder, '.icon-legend', 'agents-seen.json')))
  const [claude, codex] = await Promise.all([io.installed(io.env.ICON_AGENT_CLAUDE_BIN || 'claude'), io.installed(io.env.ICON_AGENT_CODEX_BIN || 'codex')])
  return {
    folder: io.folder,
    built: io.exists(io.join(io.folder, 'server', 'dist', 'mcp.mjs')),
    agents: agentReport(files, texts, seen),
    helper: { using, key: !!(io.env.ANTHROPIC_API_KEY || io.env.ANTHROPIC_AUTH_TOKEN), claude, codex },
  }
}
