import { describe, expect, it } from 'vitest'
import { agentFiles, agentReport, clientKind, collectAgents, hasIconLegend, noteClient, readSeen } from './agents'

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
