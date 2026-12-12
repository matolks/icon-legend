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

  it('builds a library in three steps', async () => {
    const { NewLibraryDialog } = await import('./NewLibraryDialog')
    const html = renderToStaticMarkup(<NewLibraryDialog defaultName="Library 2" onOpen={() => {}} onClose={() => {}} />)
    expect(html).toContain('Library 2')
    expect(html).toContain('Name it')
    expect(html).toContain('Starting icons')
    expect(html).toContain('A budgeting app')
    expect(html).toContain('Create empty')
    expect(html).toContain('Look')
    expect(html).toContain('Next: look')
    expect(html).toContain('What&#x27;s it for?')
  })

  it('shows style presets with sample icons in the look', async () => {
    const { LookPicker, LookSamples } = await import('./LookPicker')
    const { DEFAULT_LOOK, samplesIn } = await import('./core/stylePresets')
    const picker = renderToStaticMarkup(<LookPicker look={DEFAULT_LOOK} onChange={() => {}} />)
    expect(picker).toContain('Clean outline')
    expect(picker).toContain('Bold filled')
    expect(picker).toContain('aria-pressed="true"')
    expect(picker).toContain('Stroke')
    expect(picker).toContain('Corners')
    const samples = renderToStaticMarkup(<LookSamples icons={samplesIn(DEFAULT_LOOK)} look={DEFAULT_LOOK} />)
    for (const n of ['Home', 'Search', 'Calendar', 'Chat']) expect(samples).toContain(n)
  })

  it('asks before deleting a library, and only offers what applies', async () => {
    const { LibraryDelete } = await import('./LibraryDelete')
    const html = renderToStaticMarkup(<LibraryDelete id="abc" name="Shop" localCount={12} onCancel={() => {}} onDeleted={() => {}} />)
    expect(html).toContain('Delete “Shop”?')
    expect(html).toContain('It has 12 icons.')
    expect(html).toContain('Remove from browser')
    expect(html).not.toContain('Type <b>Shop</b>')
    expect(renderToStaticMarkup(<LibraryDelete id="default" name="My icons" localCount={3} onCancel={() => {}} onDeleted={() => {}} />)).toBe('')
  })

  it('adds icons to a library from starter sets, gaps first', async () => {
    const { GenerateDialog } = await import('./GenerateDialog')
    const { newIcon, withShapes } = await import('./core/model')
    const { makeRect } = await import('./core/geometry')
    const home = withShapes(newIcon('Home', { sizes: [24] }), 24, [{ ...makeRect({ x: 4, y: 4, w: 16, h: 16 }, 2), fill: false, stroke: true }])
    const play = withShapes(newIcon('Play', { sizes: [24] }), 24, [{ ...makeRect({ x: 4, y: 4, w: 16, h: 16 }, 2), fill: false, stroke: true }])
    const lib = { id: 'mine', name: 'Mine', icons: [home, play], style: { sizes: [24], about: 'A podcast app' } }
    const html = renderToStaticMarkup(<GenerateDialog ed={{ library: lib } as never} onClose={() => {}} />)
    expect(html).toContain('Add icons')
    expect(html).toContain('Pick some names')
    // Gaps come first, then the sets its description points to.
    expect(html).toContain('like Pause with Play')
    expect(html.indexOf('Fill the gaps')).toBeLessThan(html.indexOf('Essentials'))
    expect(html.indexOf('>Media<')).toBeLessThan(html.indexOf('Arrows and navigation'))
    expect(html).toContain('Suggested')
  })

  it('says which coding agents are connected, with one Add or Fix each', async () => {
    const { agentLine, ago, mcpSetup } = await import('./Settings')
    const now = Date.parse('2026-12-11T12:00:00Z')
    expect(ago('2026-12-11T11:55:00Z', now)).toBe('5 min ago')
    const used = agentLine({ id: 'codex', name: 'Codex', where: '~/.codex/config.toml', configured: true, seen: new Date().toISOString(), tools: true })
    expect(used).toMatchObject({ on: true, pill: 'Connected' })
    expect(used.note).toMatch(/^Using the tools/)
    expect(agentLine({ id: 'claude-code', name: 'Claude Code', where: '~/.claude.json', configured: true })).toMatchObject({ on: true, pill: 'Added', note: expect.stringMatching(/Start a new Claude Code session/) })
    expect(agentLine({ id: 'claude-code', name: 'Claude Code', configured: false }, false, true)).toMatchObject({ pill: 'Not added', action: 'add' })
    expect(agentLine({ id: 'cursor', name: 'Cursor', where: '~/.cursor/mcp.json', configured: false })).toMatchObject({ on: false, pill: 'Not added' })
    expect(agentLine({ id: 'cursor', name: 'Cursor', configured: false }).action).toBeUndefined()
    expect(agentLine({ id: 'claude-code', name: 'Claude Code', where: '~/.claude.json', configured: false }, true).note).toMatch(/drawing for the app's buttons/)
    expect(agentLine({ id: 'codex', name: 'Codex', where: '~/.codex/config.toml', configured: false }, false, false)).toMatchObject({ pill: 'Not added', note: expect.stringMatching(/npm i -g @openai\/codex/) })
    expect(agentLine({ id: 'cursor', name: 'Cursor', configured: null }).note).toBe('Not found on this computer.')
    // Codex installed but no config.toml yet: it can still be added, not "Not installed".
    expect(agentLine({ id: 'codex', name: 'Codex', configured: null }, true, true)).toMatchObject({ pill: 'Not added', action: 'add' })
    // Added from another copy of icon-legend, or not built here: Fix.
    expect(agentLine({ id: 'claude-code', name: 'Claude Code', configured: true, stale: true }, false, true)).toMatchObject({ pill: 'Needs a fix', action: 'fix' })
    expect(agentLine({ id: 'codex', name: 'Codex', configured: true }, false, true, false)).toMatchObject({ pill: 'Needs a fix', action: 'fix' })
    expect(agentLine({ id: 'cursor', name: 'Cursor', configured: true, stale: true }).action).toBeUndefined()
    const s = mcpSetup('/u/icon-legend')
    expect(s.codexToml).toBe('[mcp_servers.icon-legend]\ncommand = "node"\nargs = ["/u/icon-legend/server/dist/mcp.mjs", "--library", "/u/icon-legend/my-icons.json"]')
    expect(s.claude).toBe('claude mcp add --scope user icon-legend -- node "/u/icon-legend/server/dist/mcp.mjs" --library "/u/icon-legend/my-icons.json"')
    expect(JSON.parse(s.json).mcpServers['icon-legend'].args[0]).toBe('/u/icon-legend/server/dist/mcp.mjs')
  })

  it('gives each setup card one state and one line', async () => {
    const { buttonsPlan, agentsPlan, agentRows } = await import('./Settings')
    const agents = (over: Partial<import('./agentClient').AgentsAnswer['helper']>, claude: boolean | null, seen?: string) => ({
      folder: '/u/icon-legend',
      built: true,
      helper: { using: null, key: false, claude: true, codex: false, ...over },
      agents: [
        { id: 'claude-code' as const, name: 'Claude Code', configured: claude, seen },
        { id: 'codex' as const, name: 'Codex', configured: null },
        { id: 'cursor' as const, name: 'Cursor', configured: null },
      ],
    })
    expect(buttonsPlan(null, null).pill).toBe('Checking…')
    expect(buttonsPlan('down', null)).toMatchObject({ state: 'off', pill: 'Off', steps: [{ id: 'start' }] })
    expect(buttonsPlan({ ready: true, model: 'sonnet', backend: 'claude' }, null)).toMatchObject({ state: 'ready', pill: 'Ready', line: 'Drawing with Claude Code · sonnet.' })
    // Something else can draw: the row of choices is the fix, so no steps.
    const off = buttonsPlan({ ready: false, model: '', why: 'Codex was picked.' }, agents({}, false))
    expect(off).toMatchObject({ state: 'step', pill: 'Needs a step', line: 'Codex was picked.', steps: [] })
    expect(buttonsPlan({ ready: false, model: '' }, agents({ claude: false }, null)).steps[1].id).toBe('install-claude')

    const { modelText } = await import('./Settings')
    const models = { api: '', claude: '', codex: '' }
    expect(buttonsPlan({ ready: true, model: 'Codex', backend: 'codex', choice: 'codex', models }, null).line).toBe('Drawing with Codex · default model.')
    expect(buttonsPlan({ ready: true, model: 'Claude Code', backend: 'claude', choice: 'auto', models }, null).line).toBe('Auto picked Claude Code · default model.')
    expect(modelText({ ready: true, model: 'claude-opus-5-5', backend: 'api', models })).toBe('Opus 5.5')
    expect(modelText({ ready: true, model: 'sonnet', backend: 'claude', models: { ...models, claude: 'sonnet' } })).toBe('Sonnet')

    expect(agentRows(agents({}, false)).map((a) => a.id)).toEqual(['claude-code', 'codex'])
    expect(agentsPlan('down')).toMatchObject({ state: 'off', pill: 'Not checked' })
    expect(agentsPlan(agents({}, false))).toMatchObject({ state: 'step', pill: 'Needs a step', line: 'No agent has Icon Legend yet. Press Add on Claude Code.' })
    expect(agentsPlan(agents({}, true))).toMatchObject({ state: 'ready', line: 'Added to Claude Code. Start a new Claude Code session to load it.' })
    expect(agentsPlan(agents({}, true, new Date().toISOString())).line).toBe('Claude Code is using your libraries.')
    expect(agentsPlan(agents({ claude: false }, null)).line).toBe('Install Claude Code or Codex, then add Icon Legend to it.')
    const stale = agents({}, true)
    stale.agents[0] = { ...stale.agents[0], stale: true } as never
    expect(agentsPlan(stale)).toMatchObject({ state: 'step', line: 'Claude Code needs a fix.' })
  })

  it('offers who draws as one row of choices, with a reason on the ones that can’t', async () => {
    const { choiceBlock, CHOICES } = await import('./Settings')
    expect(CHOICES.map((c) => c.name)).toEqual(['Claude Code', 'Codex', 'API key', 'Auto'])
    const info = { folder: '/u', built: true, agents: [], helper: { using: 'claude' as const, key: false, claude: true, codex: false } }
    const h = { ready: true, model: 'Claude Code', backend: 'claude' as const, choice: 'claude' as const }
    expect(choiceBlock('claude', h, info)).toBe('')
    expect(choiceBlock('auto', h, info)).toBe('')
    expect(choiceBlock('codex', h, info)).toMatch(/npm i -g @openai\/codex/)
    expect(choiceBlock('api', h, info)).toMatch(/ANTHROPIC_API_KEY/)
    expect(choiceBlock('codex', h, null)).toBe('')
    expect(choiceBlock('claude', { ...h, choice: 'api', fixed: true }, info)).toMatch(/ICON_AGENT_BACKEND/)
  })

  it('shows Default, not Other, for a tool left on its own model, and the full model lists', async () => {
    const { ModelPicker } = await import('./Settings')
    const models = { api: '', claude: '', codex: '' }
    const codex = renderToStaticMarkup(<ModelPicker backend="codex" h={{ ready: true, model: 'Codex', backend: 'codex', models }} busy={false} onPick={() => {}} />)
    expect(codex).toMatch(/<option value="" selected="">Default<\/option>/)
    expect(codex).not.toContain('aria-label="Model name"')
    expect(codex).toContain('GPT-6.3 Astra')
    const claude = renderToStaticMarkup(<ModelPicker backend="claude" h={{ ready: true, model: 'x', backend: 'claude', models: { ...models, claude: 'claude-opus-4-8' } }} busy={false} onPick={() => {}} />)
    expect(claude).toMatch(/<option value="claude-opus-4-8" selected="">Opus 4.8<\/option>/)
    expect(claude).toContain('label="Always the newest"')
    const custom = renderToStaticMarkup(<ModelPicker backend="codex" h={{ ready: true, model: 'x', backend: 'codex', models: { ...models, codex: 'my-model' } }} busy={false} onPick={() => {}} />)
    expect(custom).toContain('value="my-model"')
    const fixed = renderToStaticMarkup(<ModelPicker backend="api" h={{ ready: true, model: 'x', backend: 'api', models: { ...models, api: 'claude-opus-5' }, modelFixed: { api: true, claude: false, codex: false } }} busy={false} onPick={() => {}} />)
    expect(fixed).toContain('ICON_AGENT_MODEL')
    expect(fixed).not.toContain('<select')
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
    expect(html).toContain('aria-current="step"')
    expect(html).toContain('Draw 1')
    expect(html).toContain('Drop SVG icons to match')
    expect(html).toContain('aria-pressed="true"')
    // With no names yet it opens on the names step: every set, all/none, nothing to draw.
    const fresh = renderToStaticMarkup(<GenerateDialog ed={{ library: { id: 'x', icons: [icon], style } } as never} onClose={() => {}} />)
    expect(fresh).toContain('Add icons')
    expect(fresh).toContain('Show all names')
    expect(fresh).toContain('Pick some names')
    const bare = renderToStaticMarkup(<GenerateDialog ed={{ library: { id: 'y', icons: [] } } as never} initialNames={['Wallet']} onClose={() => {}} />)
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
    expect(html).toContain('Presets')
    expect(html).toContain('Soft and rounded')
    expect(html).toContain('Redraw 1 with Claude')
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
    expect(html).toContain('stay in this browser')
    expect(html).toContain('No key needed')
    expect(html).toContain('Coding agents')
    expect(html).toContain('App buttons')
    expect(html).toContain('Lets Ask Claude and Add icons draw icons for you.')
    expect(html).toContain('How this works')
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
  it('pastes into another library with a repeat check and a look choice', async () => {
    const { TransferDialog } = await import('./TransferDialog')
    const { IconMenu } = await import('./IconMenu')
    const { newIcon } = await import('./core/model')
    const { makeRect } = await import('./core/geometry')
    const bell = newIcon('Bell')
    bell.variants[bell.source].shapes = [makeRect({ x: 4, y: 4, w: 16, h: 16 })]
    const target = { id: 'shop', name: 'Shop', icons: [newIcon('Bell')], style: { corner: 4 } }
    const html = renderToStaticMarkup(
      <TransferDialog incoming={{ icons: [bell], from: { id: 'default', name: 'My icons' } }} target={target} verb="Paste" onDone={() => {}} onClose={() => {}} />,
    )
    expect(html).toContain('Paste Bell to Shop')
    expect(html).toContain('Renamed to Bell 2')
    expect(html).toContain('Match Shop')
    expect(html).toContain('Keep as drawn')
    expect(html).toContain('Paste 1 icon')
    // Without a target it asks where to first.
    const pick = renderToStaticMarkup(<TransferDialog incoming={{ icons: [bell], from: { id: 'shop', name: 'Shop' } }} verb="Move" onDone={() => {}} onClose={() => {}} />)
    expect(pick).toContain('Move Bell to…')
    expect(pick).toContain('My icons')
    expect(renderToStaticMarkup(<IconMenu name="Bell" items={[]} className="lib-x" />)).toContain('More for Bell')
  })

  it('refines several icons together, starting from the ones picked', async () => {
    const { RefineManyDialog } = await import('./RefineManyDialog')
    const { newIcon, withShapes } = await import('./core/model')
    const { makeRect } = await import('./core/geometry')
    const a = withShapes(newIcon('Home', { sizes: [24] }), 24, [{ ...makeRect({ x: 4, y: 4, w: 16, h: 16 }, 2), fill: false, stroke: true }])
    const b = withShapes(newIcon('Play', { sizes: [24] }), 24, [{ ...makeRect({ x: 4, y: 4, w: 16, h: 16 }, 2), fill: false, stroke: true }])
    const lib = { id: 'mine', name: 'Mine', icons: [a, b], style: { sizes: [24] } }
    const html = renderToStaticMarkup(<RefineManyDialog ed={{ library: lib, size: 24 } as never} start={[a.id, b.id]} onClose={() => {}} />)
    expect(html).toContain('Refine several icons')
    expect(html).toContain('come back matching')
    expect(html).toContain('2 of 2 selected')
    expect(html).toContain('Clean up')
    expect(html).toContain('Refine 2')
    expect(html).toContain('Close without saving')
  })
})
