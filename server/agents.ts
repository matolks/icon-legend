/**
 * Which coding agents have Icon Legend as an MCP server, read from their own config files, and
 * which of them have actually connected. Only the mcpServers part of each file is looked at,
 * and only a yes or no leaves it. The one write is addAgent, on the person's button press,
 * and it goes through the agent's own `mcp add` command rather than editing its files.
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

export type AgentStatus = { id: AgentId | 'other'; name: string; where?: string; configured: boolean | null; seen?: string; tools?: boolean; stale?: boolean }

/** Paths compared without case or slash direction, and with JSON's doubled backslashes undone. */
const plain = (s: string) => s.replace(/\\\\/g, '/').replace(/\\/g, '/').toLowerCase()

/** Whether a config that lists Icon Legend runs this copy of it, not one in another folder. */
export function pointsHere(text: string, folder: string): boolean {
  return plain(text).includes(plain(`${folder}/server/dist/mcp.mjs`))
}

/**
 * One row per agent. configured is null when its config file isn't there (likely not
 * installed). seen and tools come from the MCP server's own note of who connected.
 */
export function agentReport(infos: AgentInfo[], texts: Record<string, string | null>, seen: Seen, folder?: string): AgentStatus[] {
  const rows: AgentStatus[] = infos.map((a) => {
    const text = texts[a.id]
    const clients = Object.entries(seen).filter(([n]) => clientKind(n) === a.id)
    const last = clients.sort((x, y) => y[1].at.localeCompare(x[1].at))[0]
    const configured = text == null ? null : hasIconLegend(text, a.format)
    return {
      id: a.id,
      name: a.name,
      where: a.where,
      configured,
      seen: last?.[1].at,
      tools: clients.some(([, s]) => s.tools) || undefined,
      // Added, but from another copy of icon-legend: it would read that copy's icons.
      stale: (configured && folder && text && !pointsHere(text, folder)) || undefined,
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
  /** Whether the CLI runs, wherever it is installed. */
  installed: (name: 'claude' | 'codex') => Promise<boolean>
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
  const [claude, codex] = await Promise.all([io.installed('claude'), io.installed('codex')])
  return {
    folder: io.folder,
    built: io.exists(io.join(io.folder, 'server', 'dist', 'mcp.mjs')),
    agents: agentReport(files, texts, seen, io.folder),
    helper: { using, key: !!(io.env.ANTHROPIC_API_KEY || io.env.ANTHROPIC_AUTH_TOKEN), claude, codex },
  }
}

/** The MCP server line for this copy of icon-legend: node, the built server and the library file. */
export function mcpArgs(folder: string, join: (...p: string[]) => string = (...p) => p.join('/')): string[] {
  return [join(folder, 'server', 'dist', 'mcp.mjs'), '--library', join(folder, 'my-icons.json')]
}

export type AddIo = {
  folder: string
  join: (...p: string[]) => string
  exists: (path: string) => boolean
  env: Record<string, string | undefined>
  run: (cmd: string, args: string[], opts: { cwd?: string; timeoutMs?: number }) => Promise<{ code: number; stdout: string; stderr: string }>
}

/**
 * Add Icon Legend to Claude Code (for every project) or Codex with their own `mcp add`
 * command, building the MCP server first if needed. Only on a button press in Settings.
 * fix: take out the old entry first with the agent's own `mcp remove`, so it points here.
 */
export async function addAgent(id: unknown, io: AddIo, fix = false): Promise<{ ok: boolean; message: string }> {
  if (id !== 'claude-code' && id !== 'codex') return { ok: false, message: 'Only Claude Code and Codex can be added from here.' }
  const mcp = io.join(io.folder, 'server', 'dist', 'mcp.mjs')
  if (!io.exists(mcp)) {
    // Under npm, npm_execpath is npm's own script, which runs on any system; else plain npm.
    const npm = io.env.npm_execpath ? [io.env.npm_node_execpath || 'node', io.env.npm_execpath] : ['npm']
    const built = await io.run(npm[0], [...npm.slice(1), 'run', 'mcp:build'], { cwd: io.folder, timeoutMs: 120_000 })
    if (built.code !== 0 || !io.exists(mcp)) return { ok: false, message: `Couldn't build the MCP server. Run npm run mcp:build in ${io.folder} and try again.` }
  }
  const args = ['node', ...mcpArgs(io.folder, io.join)]
  const bin = id === 'claude-code' ? io.env.ICON_AGENT_CLAUDE_BIN || 'claude' : io.env.ICON_AGENT_CODEX_BIN || 'codex'
  const cmd = id === 'claude-code' ? ['mcp', 'add', '--scope', 'user', 'icon-legend', '--', ...args] : ['mcp', 'add', 'icon-legend', '--', ...args]
  const name = id === 'claude-code' ? 'Claude Code' : 'Codex'
  if (fix) {
    const gone = await io.run(bin, id === 'claude-code' ? ['mcp', 'remove', '--scope', 'user', 'icon-legend'] : ['mcp', 'remove', 'icon-legend'], { cwd: io.folder, timeoutMs: 60_000 })
    if (gone.code === 127) return { ok: false, message: `${name} isn't installed here.` }
  }
  const r = await io.run(bin, cmd, { cwd: io.folder, timeoutMs: 60_000 })
  if (r.code === 127) return { ok: false, message: `${name} isn't installed here.` }
  const said = `${r.stdout}\n${r.stderr}`
  if (r.code !== 0) {
    if (/already exists/i.test(said)) return { ok: true, message: `${name} already has Icon Legend. Start a new ${name} session to use it.` }
    return { ok: false, message: `${name} said: ${said.trim().split('\n').slice(-2).join(' ').slice(0, 300) || `exit ${r.code}`}` }
  }
  return { ok: true, message: fix ? `Fixed: ${name} now runs Icon Legend from this folder. Start a new ${name} session to use it.` : `Added to ${name}. Start a new ${name} session to use it.` }
}
