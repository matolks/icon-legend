import { describe, expect, it } from 'vitest'
import { addAgent, agentFiles, agentReport, clientKind, collectAgents, hasIconLegend, noteClient, pointsHere, readSeen } from './agents'

const CODEX = `model = "gpt-5"

[mcp_servers.other]
command = "npx"

[mcp_servers.icon-legend]
command = "node"
args = ["/u/icon-legend/server/dist/mcp.mjs", "--library", "/u/icon-legend/my-icons.json"]
`

describe('finding icon-legend in agent configs', () => {
  it('reads Codex TOML, by name or by the path to mcp.mjs', () => {
    expect(hasIconLegend(CODEX, 'toml')).toBe(true)
    expect(hasIconLegend('[mcp_servers.icons]\nargs = ["/x/icon-legend/server/dist/mcp.mjs"]\n', 'toml')).toBe(true)
    expect(hasIconLegend('[mcp_servers.other]\ncommand = "npx"\n[profiles.icon-legend]\n', 'toml')).toBe(false)
  })

  it('reads mcpServers at the top or under a project, and nothing else', () => {
    expect(hasIconLegend(JSON.stringify({ mcpServers: { 'icon-legend': { command: 'node' } } }), 'json')).toBe(true)
    expect(hasIconLegend(JSON.stringify({ projects: { '/u/app': { mcpServers: { icons: { args: ['/u/icon-legend/server/dist/mcp.mjs'] } } } } }), 'json')).toBe(true)
    expect(hasIconLegend(JSON.stringify({ note: 'icon-legend mcp.mjs', mcpServers: { other: {} } }), 'json')).toBe(false)
    expect(hasIconLegend('not json', 'json')).toBe(false)
  })

  it('knows agents by the name their client sends', () => {
    expect(clientKind('claude-code')).toBe('claude-code')
    expect(clientKind('codex-mcp-client')).toBe('codex')
    expect(clientKind('cursor-vscode')).toBe('cursor')
    expect(clientKind('claude-ai')).toBe('claude-desktop')
    expect(clientKind('zed')).toBeNull()
  })

  it('puts config and who connected into one row per agent', () => {
    let seen = noteClient({}, 'codex-mcp-client', false, '2026-12-11T10:00:00Z')
    seen = noteClient(seen, 'codex-mcp-client', true, '2026-12-11T11:00:00Z')
    seen = noteClient(seen, 'zed', false, '2026-12-11T09:00:00Z')
    expect(readSeen(JSON.stringify(seen))).toEqual(seen)
    expect(readSeen('[]')).toEqual({})
    const rows = agentReport(agentFiles('darwin', {}), { codex: CODEX, 'claude-code': '{}', cursor: null, 'claude-desktop': null }, seen)
    expect(rows.map((r) => [r.name, r.configured, !!r.tools])).toEqual([
      ['Claude Code', false, false],
      ['Codex', true, true],
      ['Cursor', null, false],
      ['Claude Desktop', null, false],
      ['zed', true, false],
    ])
    expect(rows[1].seen).toBe('2026-12-11T11:00:00Z')
  })

  it('spots an entry that runs another copy of icon-legend', () => {
    const here = JSON.stringify({ mcpServers: { 'icon-legend': { command: 'node', args: ['/app/server/dist/mcp.mjs'] } } })
    const there = here.replace('/app/', '/old/icon-legend/')
    expect(pointsHere(here, '/app')).toBe(true)
    expect(pointsHere(there, '/app')).toBe(false)
    expect(pointsHere(JSON.stringify({ args: ['C:\\Users\\v\\icon-legend\\server\\dist\\mcp.mjs'] }), 'C:\\Users\\v\\icon-legend')).toBe(true)
    const files = agentFiles('linux', {})
    const rows = agentReport(files, { 'claude-code': there, codex: null, cursor: here, 'claude-desktop': null }, {}, '/app')
    expect(rows.find((r) => r.id === 'claude-code')).toMatchObject({ configured: true, stale: true })
    expect(rows.find((r) => r.id === 'cursor')?.stale).toBeUndefined()
  })

  it('collects everything Settings shows without writing anything', async () => {
    const files: Record<string, string> = { '/home/v/.codex/config.toml': CODEX, '/app/server/dist/mcp.mjs': '' }
    const out = await collectAgents(
      {
        home: '/home/v',
        platform: 'linux',
        env: { ANTHROPIC_API_KEY: 'sk-x' },
        folder: '/app',
        join: (...p) => p.join('/'),
        read: (p) => files[p] ?? null,
        exists: (p) => p in files,
        installed: async (bin) => bin === 'codex',
      },
      'api',
    )
    expect(out.built).toBe(true)
    expect(out.helper).toEqual({ using: 'api', key: true, claude: false, codex: true })
    expect(out.agents.find((a) => a.id === 'codex')?.configured).toBe(true)
    expect(JSON.stringify(out)).not.toContain('sk-x')
  })
})

describe('adding Icon Legend to an agent', () => {
  const io = (built: boolean, answer: (cmd: string, args: string[]) => { code: number; stdout?: string; stderr?: string }) => {
    const calls: { cmd: string; args: string[] }[] = []
    const files = new Set(built ? ['/app/server/dist/mcp.mjs'] : [])
    return {
      calls,
      io: {
        folder: '/app',
        join: (...p: string[]) => p.join('/'),
        exists: (p: string) => files.has(p),
        env: {},
        run: async (cmd: string, args: string[]) => {
          calls.push({ cmd, args })
          if (args.includes('mcp:build')) files.add('/app/server/dist/mcp.mjs')
          return { stdout: '', stderr: '', ...answer(cmd, args) }
        },
      },
    }
  }

  it('builds the MCP server if needed, then runs Claude Code’s own mcp add for every project', async () => {
    const t = io(false, () => ({ code: 0 }))
    const r = await addAgent('claude-code', t.io)
    expect(r.ok).toBe(true)
    expect(t.calls[0].args).toContain('mcp:build')
    expect(t.calls[1]).toEqual({ cmd: 'claude', args: ['mcp', 'add', '--scope', 'user', 'icon-legend', '--', 'node', '/app/server/dist/mcp.mjs', '--library', '/app/my-icons.json'] })
  })

  it('takes "already exists" as done and says when the CLI is missing', async () => {
    expect((await addAgent('codex', io(true, () => ({ code: 1, stderr: 'Error: server icon-legend already exists' })).io)).ok).toBe(true)
    expect(await addAgent('codex', io(true, () => ({ code: 127 })).io)).toEqual({ ok: false, message: "Codex isn't installed here." })
  })

  it('fixes an old entry by removing it with the agent’s own command, then adding it again', async () => {
    const t = io(true, () => ({ code: 0 }))
    const r = await addAgent('claude-code', t.io, true)
    expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/^Fixed/) })
    expect(t.calls.map((c) => c.args.slice(0, 2).join(' '))).toEqual(['mcp remove', 'mcp add'])
    expect(t.calls[0].args).toEqual(['mcp', 'remove', '--scope', 'user', 'icon-legend'])
    const c = io(true, (_cmd, args) => ({ code: args[1] === 'remove' ? 1 : 0, stderr: 'not found' }))
    expect((await addAgent('codex', c.io, true)).ok).toBe(true)
    expect(c.calls[0].args).toEqual(['mcp', 'remove', 'icon-legend'])
  })

  it('only adds to Claude Code or Codex', async () => {
    const t = io(true, () => ({ code: 0 }))
    expect((await addAgent('cursor', t.io)).ok).toBe(false)
    expect(t.calls).toHaveLength(0)
  })
})
