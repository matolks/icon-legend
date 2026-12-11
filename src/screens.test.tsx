import { beforeAll, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const memory = () => {
  const data: Record<string, string> = {}
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), removeItem: (k: string) => void delete data[k], clear: () => {}, key: () => null, length: 0 }
}

beforeAll(() => {
  Object.assign(globalThis, { localStorage: memory(), sessionStorage: memory() })
})

describe('screens', () => {
  it('lists libraries with the default one marked', async () => {
    const { Libraries } = await import('./LibrariesPage')
    const html = renderToStaticMarkup(<Libraries onOpen={() => {}} onSettings={() => {}} />)
    expect(html).toContain('My icons')
    expect(html).toContain('default')
    expect(html).toContain('Build library')
    expect(html).toContain('Import…')
    expect(html).toContain('Export…')
    // Getting started shows until it's hidden.
    expect(html).toContain('Getting started')
    expect(html).toContain('0 of 3')
    expect(html).toContain('claude mcp add --scope user icon-legend')
  })

  it('offers starter sets when making a library', async () => {
    const { NewLibraryDialog } = await import('./NewLibraryDialog')
    const html = renderToStaticMarkup(<NewLibraryDialog defaultName="Library 2" onOpen={() => {}} onClose={() => {}} />)
    expect(html).toContain('Library 2')
    expect(html).toContain('Essentials')
    expect(html).toContain('Create empty')
    expect(html).toContain('Pick some names')
    expect(html).toContain('What&#x27;s it for?')
  })

  it('adds starter icons to a library, skipping names it has', async () => {
    const { AddStartersDialog } = await import('./AddStartersDialog')
    const { writeLibrary } = await import('./libraries')
    const { newIcon, withShapes } = await import('./core/model')
    const { makeRect } = await import('./core/geometry')
    const home = withShapes(newIcon('Home', { sizes: [24] }), 24, [{ ...makeRect({ x: 4, y: 4, w: 16, h: 16 }, 2), fill: false, stroke: true }])
    const play = withShapes(newIcon('Play', { sizes: [24] }), 24, [{ ...makeRect({ x: 4, y: 4, w: 16, h: 16 }, 2), fill: false, stroke: true }])
    writeLibrary(localStorage, { id: 'mine', name: 'Mine', icons: [home, play], style: { about: 'A podcast app' } })
    const html = renderToStaticMarkup(<AddStartersDialog entries={[{ id: 'mine', name: 'Mine', count: 1, updatedAt: '' }]} start="mine" onOpen={() => {}} onClose={() => {}} />)
    expect(html).toContain('Add starter icons')
    expect(html).toContain('Show names')
    expect(html).toMatch(/\d+ of \d+ new/)
    expect(html).toContain('Pick some names')
    // Gaps come first, then the sets its description points to.
    expect(html).toContain('like Pause with Play')
    expect(html.indexOf('Fill the gaps')).toBeLessThan(html.indexOf('Essentials'))
    expect(html.indexOf('>Media<')).toBeLessThan(html.indexOf('Arrows and navigation'))
    expect(html).toContain('Suggested')
  })

  it('says which coding agents are connected, and how to connect the rest', async () => {
    const { agentLine, ago, mcpSetup } = await import('./Settings')
    const now = Date.parse('2026-12-11T12:00:00Z')
    expect(ago('2026-12-11T11:55:00Z', now)).toBe('5 min ago')
    const used = agentLine({ id: 'codex', name: 'Codex', where: '~/.codex/config.toml', configured: true, seen: new Date().toISOString(), tools: true })
    expect(used).toMatchObject({ on: true, pill: 'Connected' })
    expect(used.note).toMatch(/^Using Icon Legend's tools/)
    expect(agentLine({ id: 'claude-code', name: 'Claude Code', where: '~/.claude.json', configured: true })).toMatchObject({ on: true, pill: 'Added', note: expect.stringMatching(/Start a new Claude Code session/) })
    expect(agentLine({ id: 'cursor', name: 'Cursor', where: '~/.cursor/mcp.json', configured: false })).toMatchObject({ on: false, pill: 'Not added' })
    expect(agentLine({ id: 'claude-code', name: 'Claude Code', where: '~/.claude.json', configured: false }, true).note).toMatch(/already drawing for this app's buttons/)
    expect(agentLine({ id: 'codex', name: 'Codex', where: '~/.codex/config.toml', configured: false }, false, false).note).toMatch(/npm i -g @openai\/codex/)
    expect(agentLine({ id: 'cursor', name: 'Cursor', configured: null }).note).toBe('Not found on this computer.')
    const s = mcpSetup('/u/icon-legend')
    expect(s.codexToml).toBe('[mcp_servers.icon-legend]\ncommand = "node"\nargs = ["/u/icon-legend/server/dist/mcp.mjs", "--library", "/u/icon-legend/my-icons.json"]')
    expect(s.claude).toBe('claude mcp add --scope user icon-legend -- node "/u/icon-legend/server/dist/mcp.mjs" --library "/u/icon-legend/my-icons.json"')
    expect(JSON.parse(s.json).mcpServers['icon-legend'].args[0]).toBe('/u/icon-legend/server/dist/mcp.mjs')
  })

  it('shows what new icons will match before drawing', async () => {
    const { GenerateDialog } = await import('./GenerateDialog')
    const { makeRect } = await import('./core/geometry')
    const { newIcon, withShapes } = await import('./core/model')
    const icon = withShapes(newIcon('Card', { sizes: [16, 24] }), 16, [{ ...makeRect({ x: 2, y: 2, w: 12, h: 12 }, 1), fill: false, stroke: true }])
    const style = { sizes: [16, 24], references: [icon.id], about: 'A budgeting app', notes: 'Rounded, airy' }
    const html = renderToStaticMarkup(<GenerateDialog ed={{ library: { id: 'x', icons: [icon], style } } as never} initialNames={['Wallet']} onClose={() => {}} />)
    expect(html).toContain('Claude matches')
    expect(html).toContain('aria-label="Card"')
    expect(html).toContain('A budgeting app')
    expect(html).toContain('Rounded, airy')
    expect(html).toContain('draw it again if it&#x27;s off')
    expect(html).toContain('Also draw it at 24 px')
    // Names passed in start ticked in their set, which opens with every name and all/none.
    expect(html).toContain('1 picked')
    expect(html).toContain('Select all')
    expect(html).toContain('Select none')
    expect(html).toContain('Show all names')
    expect(html).toContain('Drop SVG icons to match')
    expect(html).toContain('aria-pressed="true"')
    const bare = renderToStaticMarkup(<GenerateDialog ed={{ library: { id: 'y', icons: [] } } as never} onClose={() => {}} />)
    expect(bare).toContain('No reference icons yet')
    expect(bare).toContain('No notes for Claude yet')
  })

  it('shows the style panel with a before and after grid', async () => {
    const { StylePanel } = await import('./StylePanel')
    const { makeRect } = await import('./core/geometry')
    const { newIcon, withShapes } = await import('./core/model')
    const icon = withShapes(newIcon('Card', { sizes: [16, 24] }), 16, [{ ...makeRect({ x: 2, y: 2, w: 12, h: 12 }, 1), fill: false, stroke: true }])
    const ed = { library: { id: 'x', name: 'X', icons: [icon], style: { sizes: [16, 24] } }, restyle: () => ({ changed: 0, check: [] }) }
    const html = renderToStaticMarkup(<StylePanel ed={ed as never} onClose={() => {}} />)
    expect(html).toContain('Before and after')
    expect(html).toContain('Line ends')
    expect(html).toContain('Card')
    expect(html).toContain('Move a setting to see what changes.')
    expect(html).toContain('Notes for Claude')
    expect(html).toContain('About this library')
    expect(html).toContain('Where icons go')
    expect(html).toContain('Medium · 20 px')
    const from = renderToStaticMarkup(<StylePanel ed={ed as never} start={{ style: { corner: 2 }, fields: ['corner'], from: 'Card' }} onClose={() => {}} />)
    expect(from).toContain('These come from “Card”')
    expect(from).toContain('Apply to library')
  })

  it('starts a new theme from the code, and keeps the form for editing', async () => {
    const { ThemeDialog } = await import('./ThemeDialog')
    const { starterTheme } = await import('./core/theme')
    const t = starterTheme(undefined, 'Brand')
    const code = renderToStaticMarkup(<ThemeDialog theme={t} title="Theme from your code" library="Acme" start="code" onSave={() => {}} onClose={() => {}} />)
    expect(code).toContain('Drop your theme files here')
    expect(code).toContain('Copy prompt')
    expect(code).toContain('Download theme.json')
    expect(code).toContain('Edit by hand')
    expect(code).not.toContain('Card radius')
    const form = renderToStaticMarkup(<ThemeDialog theme={t} title="Edit Brand" onSave={() => {}} onClose={() => {}} />)
    expect(form).toContain('Card radius')
    expect(form).toContain('Get from your code')
  })

  it('hides getting started once dismissed', async () => {
    const { writeFirstRun } = await import('./firstRun')
    writeFirstRun(localStorage, { hidden: true })
    const { Libraries } = await import('./LibrariesPage')
    const html = renderToStaticMarkup(<Libraries onOpen={() => {}} onSettings={() => {}} />)
    expect(html).not.toContain('Getting started')
    const { SettingsDialog } = await import('./Settings')
    expect(renderToStaticMarkup(<SettingsDialog onOpen={() => {}} onClose={() => {}} />)).toContain('Show the getting started list again')
    writeFirstRun(localStorage, { hidden: false })
  })

  it('shows the database and agent settings with no key box for the agent', async () => {
    const { SettingsDialog } = await import('./Settings')
    const html = renderToStaticMarkup(<SettingsDialog onOpen={() => {}} onClose={() => {}} />)
    // Not connected: one Connect button, and the form only opens from it.
    expect(html).toContain('Connect database')
    expect(html).not.toContain('<input')
    expect(html).toContain('Optional')
    expect(html).toContain('works fully without one')
    expect(html).toContain('No key needed')
    expect(html).toContain('Use Icon Legend from your coding agent')
    expect(html).toContain('Drawing for this app')
    expect(html).toContain('Two separate connections')
    expect(html).toContain('Checking…')
    expect(html).toContain('server/.env')
    expect(html).toContain('npm run agent')
  })

  it('draws the preview in each view without breaking', async () => {
    const { Preview } = await import('./Preview')
    const { newIcon } = await import('./core/model')
    const { makeEllipse, makeRect } = await import('./core/geometry')
    const a = newIcon('Box')
    a.variants[a.source].shapes = [makeRect({ x: 4, y: 4, w: 16, h: 16 })]
    const b = newIcon('Ring')
    b.variants[b.source].shapes = [makeEllipse({ x: 4, y: 4, w: 16, h: 16 })]
    const ed = { library: { id: 'default', name: 'My icons', icons: [a, b] }, icon: a, setThemes: () => {} } as unknown as import('./store').Editor
    const html = renderToStaticMarkup(<Preview ed={ed} onOpen={() => {}} />)
    expect(html).toContain('Scenes')
    expect(html).toContain('Tab bar')
    expect(html).toContain('Dark · Box')
  })
})
