import { useEffect, useRef, useState } from 'react'
import SCHEMA from '../supabase/schema.sql?raw'
import { addToAgent, agentsStatus, health, setBackend, type AgentsAnswer, type AgentStatus, type Health } from './agentClient'
import { databaseProblem, databaseReady, databaseSource, listLibraries, loadLibrary, sqlEditorUrl, testConnection, type RemoteLibrary, type SetupReport } from './database'
import { clearDbSettings, writeDbSettings } from './dbSettings'
import { FIRST_RUN_EVENT, readFirstRun, writeFirstRun } from './firstRun'
import { syncState } from './libraries'
import type { Library } from './core/model'

/** Set before a reload so Settings opens again once the app is back. */
export const BACK_TO_SETTINGS = 'icon-legend.back-to-settings'

const reconnect = () => {
  sessionStorage.setItem(BACK_TO_SETTINGS, '1')
  location.reload()
}

const MCP_ARGS = 'node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"'
export const MCP_LINES = {
  build: 'npm run mcp:build',
  claude: `claude mcp add --scope user icon-legend -- ${MCP_ARGS}`,
  codex: `codex mcp add icon-legend -- ${MCP_ARGS}`,
}

/** How the helper is answering, in words. */
export const BACKEND_NAMES: Record<string, string> = {
  api: 'API key from server/.env',
  claude: 'Claude Code, with your sign-in',
  codex: 'Codex, with your sign-in',
}

/** The host of a project URL, like abcd1234.supabase.co, to show which database is connected. */
function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/** A small button that copies text and says so for a moment. */
export function CopyButton({ text, label = 'Copy', onCopy }: { text: string; label?: string; onCopy?: () => void }) {
  const [done, setDone] = useState<'' | 'ok' | 'no'>('')
  const copy = () => {
    navigator.clipboard?.writeText(text).then(
      () => {
        setDone('ok')
        onCopy?.()
      },
      () => setDone('no'),
    )
    setTimeout(() => setDone(''), 1600)
  }
  return (
    <button className={done === 'ok' ? 'copy-btn done' : 'copy-btn'} onClick={copy} aria-live="polite">
      {done === 'ok' ? 'Copied' : done === 'no' ? 'Select and copy' : label}
    </button>
  )
}

/** A command on one line with its own Copy button. */
export function Command({ label, text, onCopy }: { label?: string; text: string; onCopy?: () => void }) {
  return (
    <div className="set-cmd">
      {label && <span className="set-cmd-label">{label}</span>}
      <code>{text}</code>
      <CopyButton text={text} onCopy={onCopy} />
    </div>
  )
}

/**
 * Settings, from the gear in the header. The database URL and publishable key can live in this
 * browser (they're meant to be public); model keys never do, they stay in server/.env.
 */
export type SettingsSection = 'database' | 'agents'

export function SettingsDialog({ onOpen, onClose, section }: { onOpen: (id: string, pull?: Library) => void; onClose: () => void; section?: SettingsSection }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [guide, setGuide] = useState(() => (typeof localStorage === 'undefined' ? false : readFirstRun(localStorage).hidden))
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    if (section) dialog.current?.querySelector(`#set-${section === 'database' ? 'db' : 'agents'}`)?.scrollIntoView({ block: 'start' })
  }, [section])
  const showGuide = () => {
    writeFirstRun(localStorage, { hidden: false })
    window.dispatchEvent(new Event(FIRST_RUN_EVENT))
    setGuide(false)
  }
  const open = (id: string, pull?: Library) => {
    dialog.current?.close()
    onOpen(id, pull)
  }
  return (
    <dialog ref={dialog} className="export-dialog settings-dialog" aria-labelledby="set-title" onClose={onClose}>
      <div className="ex-body">
        <div className="ex-head">
          <h2 id="set-title">Settings</h2>
          <button className="icon-btn" aria-label="Close" onClick={() => dialog.current?.close()}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <DatabaseSection onOpen={open} />
        <AgentSection />
        {guide && (
          <p className="set-foot">
            <button className="pv-link" onClick={showGuide}>
              Show the getting started list again
            </button>
          </p>
        )}
      </div>
    </dialog>
  )
}

/** What a setup check found, one line per check, with the fix beside anything missing. */
function SetupList({ report }: { report: SetupReport }) {
  return (
    <ul className="set-checks">
      {report.checks.map((c) => (
        <li key={c.what} className={c.ok ? 'ok' : 'bad'}>
          <span className="set-check-mark" aria-hidden="true">
            {c.ok ? '✓' : '!'}
          </span>
          <span>
            <b>{c.what}</b>
            {!c.ok && c.fix && <small>{c.fix}</small>}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Step 2: the schema, ready to paste into the project's SQL editor. */
function SchemaStep({ projectUrl }: { projectUrl: string }) {
  const editor = sqlEditorUrl(projectUrl)
  return (
    <div className="set-step">
      <div className="set-step-head">
        <span className="set-step-n">2</span>
        <b>Set up tables</b>
      </div>
      <p className="hint">
        Paste this into your project's SQL editor and press Run. It's safe to run again and keeps your rows.
      </p>
      <div className="set-sql">
        <pre>
          <code>{SCHEMA}</code>
        </pre>
      </div>
      <div className="set-actions">
        <CopyButton text={SCHEMA} label="Copy SQL" />
        <a className="set-link" href={editor ?? 'https://supabase.com/dashboard'} target="_blank" rel="noreferrer noopener">
          {editor ? 'Open SQL editor' : 'Open Supabase'}
        </a>
      </div>
    </div>
  )
}

/** Open when this browser has every icon, otherwise offer to bring the rest in first. */
export function SyncButton({ remote, onOpen, onPull }: { remote: RemoteLibrary; onOpen: (id: string) => void; onPull: (r: RemoteLibrary) => void }) {
  const state = syncState(localStorage, remote)
  if (state.kind === 'open') return <button onClick={() => onOpen(remote.id)}>Open</button>
  if (state.kind === 'import')
    return (
      <button disabled={!remote.count} title={remote.count ? 'Keep a copy in this browser and open it' : 'Nothing to import yet'} onClick={() => onPull(remote)}>
        Import
      </button>
    )
  return (
    <button className="primary" title={`This browser is missing ${state.missing} of its icons. They’re added; icons already here stay as they are.`} onClick={() => onPull(remote)}>
      Get {state.missing} from database
    </button>
  )
}

function DatabaseSection({ onOpen }: { onOpen: (id: string, pull?: Library) => void }) {
  const [adding, setAdding] = useState(false)
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [note, setNote] = useState('')
  const [report, setReport] = useState<SetupReport | null>(null)
  const [busy, setBusy] = useState(false)
  const [remote, setRemote] = useState<RemoteLibrary[] | null>(null)
  const [listNote, setListNote] = useState('')

  useEffect(() => {
    if (!databaseReady) return
    listLibraries().then(setRemote, (e: Error) => setListNote(`Couldn’t list the libraries: ${e.message}`))
  }, [])

  const check = async (u: string, k: string) => {
    setBusy(true)
    setNote('Checking…')
    setReport(null)
    try {
      const r = await testConnection(u, k)
      setReport(r)
      setNote(
        r.icons === null
          ? 'Reached the project, but its tables aren’t set up yet.'
          : `Reached it: ${r.icons} ${r.icons === 1 ? 'icon' : 'icons'}${r.libraries === null ? '' : ` in ${r.libraries} ${r.libraries === 1 ? 'library' : 'libraries'}`}.${r.ready ? ' Everything is set up.' : ''}`,
      )
      return r
    } catch (e) {
      setNote(`Couldn’t connect: ${(e as Error).message}`)
      return null
    } finally {
      setBusy(false)
    }
  }
  const connect = async () => {
    const r = report ?? (await check(url, key))
    if (!r || r.icons === null) return
    try {
      writeDbSettings(localStorage, { url, key })
      reconnect()
    } catch (e) {
      setNote((e as Error).message)
    }
  }
  const disconnect = () => {
    clearDbSettings(localStorage)
    reconnect()
  }
  /** Bring the database's copy into this browser (adding only what's missing here), then open it. */
  const pull = async (r: RemoteLibrary) => {
    setListNote(`Loading “${r.name}” from the database…`)
    try {
      onOpen(r.id, await loadLibrary(r.id))
    } catch (e) {
      setListNote((e as Error).message)
    }
  }
  const edit = (set: (v: string) => void) => (v: string) => {
    set(v)
    setReport(null)
  }
  const usable = report !== null && report.icons !== null

  return (
    <section className="set-card" aria-labelledby="set-db">
      <div className="set-row">
        <span className={databaseReady ? 'set-dot on' : 'set-dot'} aria-hidden="true" />
        <div className="set-what">
          <h3 id="set-db">
            Database <span className="set-tag">Optional</span>
          </h3>
          <p>
            {databaseReady
              ? `Connected to ${hostOf(databaseSource.url)}${databaseSource.from === 'env' ? ', from .env' : ''}.`
              : databaseSource.from === 'none'
                ? 'The app works fully without one: your icons stay in this browser. Connect Supabase to sync and back them up.'
                : `Not connected. ${databaseProblem ?? ''}`}
          </p>
        </div>
        {databaseReady ? (
          <div className="set-actions">
            <button disabled={busy} onClick={() => check(databaseSource.url, databaseSource.key)}>
              {busy ? 'Checking…' : 'Test'}
            </button>
            {databaseSource.from === 'browser' && (
              <button className="quiet-danger" onClick={disconnect}>
                Disconnect
              </button>
            )}
          </div>
        ) : (
          !adding && (
            <button className="primary" onClick={() => setAdding(true)}>
              Connect database
            </button>
          )
        )}
      </div>

      {!databaseReady && adding && (
        <div className="set-form">
          <div className="set-step">
            <div className="set-step-head">
              <span className="set-step-n">1</span>
              <b>Your Supabase project</b>
            </div>
            <label className="set-field">
              <span>Project URL</span>
              <input value={url} onChange={(e) => edit(setUrl)(e.target.value)} placeholder="https://abcd1234.supabase.co" spellCheck={false} autoComplete="off" autoFocus />
            </label>
            <label className="set-field">
              <span>Publishable key</span>
              <input value={key} onChange={(e) => edit(setKey)(e.target.value)} placeholder="sb_publishable_… or the anon key" spellCheck={false} autoComplete="off" />
            </label>
            <p className="hint">Both are in Supabase under Project Settings, API. The publishable key is safe in a browser; a secret or service_role key is refused.</p>
          </div>
          <SchemaStep projectUrl={url} />
          <div className="set-step">
            <div className="set-step-head">
              <span className="set-step-n">3</span>
              <b>Check and connect</b>
            </div>
            {report && <SetupList report={report} />}
            <div className="set-actions">
              <button onClick={() => setAdding(false)}>Cancel</button>
              <button disabled={busy || !url || !key} onClick={() => check(url, key)}>
                {busy ? 'Checking…' : 'Check setup'}
              </button>
              <button className="primary" disabled={busy || !url || !key || (report !== null && !usable)} onClick={connect}>
                {report && usable && !report.ready ? 'Connect anyway' : 'Connect'}
              </button>
            </div>
          </div>
        </div>
      )}
      {note && <p className="hint" role="status">{note}</p>}
      {databaseReady && report && <SetupList report={report} />}
      {databaseReady && (
        <details className="set-more" open={report !== null && !report.ready}>
          <summary>Set up or repair tables</summary>
          <SchemaStep projectUrl={databaseSource.url} />
        </details>
      )}
      {databaseReady && databaseSource.from === 'env' && <p className="hint">To change or disconnect it, edit VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env and restart the dev server.</p>}

      {databaseReady && remote && (
        <>
          <h4>Libraries in the database</h4>
          {!remote.length ? (
            <p className="hint">None yet.</p>
          ) : (
            <ul className="set-libs">
              {remote.map((r) => (
                <li key={r.id}>
                  <span className="set-lib-name">{r.name}</span>
                  <small>
                    {r.count} {r.count === 1 ? 'icon' : 'icons'}
                  </small>
                  <SyncButton remote={r} onOpen={onOpen} onPull={pull} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {listNote && <p className="hint" role="status">{listNote}</p>}
    </section>
  )
}

/** Where an agent's MCP setup goes, for this copy of icon-legend. */
export function mcpSetup(folder?: string) {
  const mcp = folder ? `${folder}/server/dist/mcp.mjs` : '$PWD/server/dist/mcp.mjs'
  const lib = folder ? `${folder}/my-icons.json` : '$PWD/my-icons.json'
  const args = `node "${mcp}" --library "${lib}"`
  const json = JSON.stringify({ mcpServers: { 'icon-legend': { command: 'node', args: [mcp, '--library', lib] } } }, null, 2)
  return {
    claude: `claude mcp add --scope user icon-legend -- ${args}`,
    codex: `codex mcp add icon-legend -- ${args}`,
    codexToml: `[mcp_servers.icon-legend]\ncommand = "node"\nargs = ${JSON.stringify([mcp, '--library', lib]).replace(/","/g, '", "')}`,
    json,
  }
}

/** "5 min ago", for when an agent last connected. */
export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
  if (!Number.isFinite(s)) return ''
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.round(s / 60)} min ago`
  if (s < 86400) return `${Math.round(s / 3600)} h ago`
  return `${Math.round(s / 86400)} d ago`
}

function Snippet({ label, text }: { label: string; text: string }) {
  return (
    <div className="set-snippet">
      <div className="set-snippet-head">
        <span className="set-cmd-label">{label}</span>
        <CopyButton text={text} />
      </div>
      <pre>{text}</pre>
    </div>
  )
}

/** How one agent's row reads: its pill and the line under it. drawsButtons: it already draws for the app's buttons. */
export function agentLine(a: AgentStatus, drawsButtons = false, cli?: boolean): { on: boolean; pill: string; note: string } {
  const when = a.seen ? ago(a.seen) : ''
  if (a.tools) return { on: true, pill: 'Connected', note: `Using Icon Legend's tools, last ${when}.` }
  if (a.seen) return { on: true, pill: 'Connected', note: `Connected ${when}, but hasn't listed the tools yet.` }
  if (a.configured) return { on: true, pill: 'Added', note: `Set up in ${a.where}. Start a new ${a.name} session so it loads the tools.` }
  if (a.configured === false && cli === false)
    return {
      on: false,
      pill: 'Not added',
      note:
        a.id === 'codex'
          ? `Codex has settings here, but the codex command wasn't found. Install it with npm i -g @openai/codex to add Icon Legend in one click, or add it by hand.`
          : `${a.name} has settings here, but its command wasn't found. Add Icon Legend by hand.`,
    }
  if (a.configured === false)
    return {
      on: false,
      pill: 'Not added',
      note: drawsButtons
        ? `Signed in, and already drawing for this app's buttons. To use Icon Legend from ${a.name} itself, add it once.`
        : `Installed. Add Icon Legend to it once to use it from there.`,
    }
  return { on: false, pill: 'Not installed', note: 'Not found on this computer.' }
}

function AgentRow({ a, setup, built, drawsButtons, cli, onCheck }: { a: AgentStatus; setup: ReturnType<typeof mcpSetup>; built: boolean; drawsButtons: boolean; cli?: boolean; onCheck: () => void }) {
  const line = agentLine(a, drawsButtons, cli)
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState<'busy' | { ok: boolean; text: string } | null>(null)
  const canAdd = (a.id === 'claude-code' || a.id === 'codex') && a.configured === false && cli !== false
  const add = () => {
    setAdding('busy')
    addToAgent(a.id as 'claude-code' | 'codex').then(
      (r) => {
        setAdding({ ok: true, text: r.message })
        onCheck()
      },
      (e: Error) => setAdding({ ok: false, text: e.message }),
    )
  }
  return (
    <li className="set-agent-row">
      <div className="set-agent-head">
        <b>{a.name}</b>
        <span className={`set-pill ${line.on ? 'on' : a.configured === null ? 'idle' : 'off'}`}>{line.pill}</span>
        {canAdd && (
          <button className="primary set-add" disabled={adding === 'busy'} onClick={add}>
            {adding === 'busy' ? 'Adding…' : `Add to ${a.name}`}
          </button>
        )}
        {a.id !== 'other' && a.configured !== null && (
          <button className="pv-link" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide' : canAdd ? 'Do it by hand' : 'Setup'}
          </button>
        )}
      </div>
      <p className="hint">{line.note}</p>
      {adding && adding !== 'busy' && <p className={adding.ok ? 'hint' : 'hint warn'} role="status">{adding.text}</p>}
      {open && (
        <div className="set-agent-setup">
          {!built && <Command label="First" text={MCP_LINES.build} />}
          {a.id === 'claude-code' && <Command label="Run" text={setup.claude} />}
          {a.id === 'codex' && (
            <>
              <Snippet label="Add to ~/.codex/config.toml" text={setup.codexToml} />
              <Command label="Or run" text={setup.codex} />
              <p className="hint">Then start a new Codex session and ask it to list Icon Legend's tools. Check again here to see that it can.</p>
              <button onClick={onCheck}>Check Codex</button>
            </>
          )}
          {(a.id === 'cursor' || a.id === 'claude-desktop') && <Snippet label={`Add to ${a.where}`} text={setup.json} />}
          <p className="hint">{canAdd ? `Add to ${a.name} runs the same command for you.` : `Nothing here changes ${a.name}'s settings. You add it, then restart ${a.name}.`}</p>
        </div>
      )}
    </li>
  )
}

const HELPERS: { id: 'api' | 'claude' | 'codex'; name: string; have: (h: AgentsAnswer['helper']) => boolean; yes: string; no: string }[] = [
  { id: 'api', name: 'API key', have: (h) => h.key, yes: 'Set in server/.env', no: 'Not set' },
  { id: 'claude', name: 'Claude Code', have: (h) => h.claude, yes: 'Installed', no: 'Not found' },
  { id: 'codex', name: 'Codex', have: (h) => h.codex, yes: 'Installed', no: 'Not found' },
]

function AgentSection() {
  const [state, setState] = useState<Health | string | null>(null)
  const [list, setList] = useState<AgentsAnswer | string | null>(null)
  const check = () => {
    setState(null)
    setList(null)
    health().then(setState, (e: Error) => setState(e.message))
    agentsStatus().then(setList, (e: Error) => setList(e.message))
  }
  useEffect(check, [])
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<{ ok: boolean; text: string } | null>(null)
  const pick = (id: string) => {
    setPicking(true)
    setPicked(null)
    setBackend(id)
      .then(
        (r) => setPicked({ ok: true, text: r.message }),
        (e: Error) => setPicked({ ok: false, text: e.message }),
      )
      .finally(() => {
        setPicking(false)
        check()
      })
  }
  const ready = typeof state === 'object' && !!state?.ready
  const pill = state === null ? 'Checking' : typeof state === 'string' ? 'Not running' : state.ready ? 'Running' : 'No model'
  const how = typeof state === 'object' && state ? [state.backend ? BACKEND_NAMES[state.backend] : null, state.model].filter(Boolean).join(' · ') : ''
  const info = typeof list === 'object' ? list : null
  const setup = mcpSetup(info?.folder)
  const connected = info?.agents.filter((a) => agentLine(a).on) ?? []

  const refresh = (
    <button className="icon-btn" aria-label="Check again" title="Check again" onClick={check}>
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  )

  const buttonsCard = (
    <div className="set-card set-agent">
      <div className="set-agent-head">
        <b>Drawing for this app's buttons</b>
        <span className={`set-pill ${ready ? 'on' : state === null ? 'wait' : 'off'}`}>{pill}</span>
        {refresh}
      </div>
      {how && <p className="set-how">{how}</p>}
      {typeof state === 'object' && state && !state.ready && state.why && <p className="hint">{state.why}</p>}
      <p className="hint">
        When you press Ask Claude, Make icons or a starter set, this app hands the drawing to a small helper on your computer, which uses the one you pick here. Claude Code and Codex use your own sign-in and count toward their limits. An API key goes in server/.env and never reaches the browser.
      </p>
      {typeof state === 'object' && state && (
        <div className="set-agent-list" role="radiogroup" aria-label="Draw with">
          {(['auto', 'api', 'claude', 'codex'] as const).map((id) => {
            const h = HELPERS.find((x) => x.id === id)
            const have = !h || !info ? null : h.have(info.helper)
            const using = id !== 'auto' && state.ready && state.backend === id
            const codexAppOnly = id === 'codex' && info && !info.helper.codex && info.agents.some((a) => a.id === 'codex' && a.configured !== null)
            return (
              <label key={id} className="set-agent-row set-pick">
                <div className="set-agent-head">
                  <input type="radio" name="draw-with" checked={(state.choice ?? 'auto') === id} disabled={!!state.fixed || picking} onChange={() => pick(id)} />
                  <b>{id === 'auto' ? 'Auto' : h!.name}</b>
                  {id === 'auto' ? <span className="set-how">API key, then Claude Code, then Codex</span> : have !== null && <span className={`set-pill ${have ? 'on' : 'idle'}`}>{have ? h!.yes : h!.no}</span>}
                  {using && <span className="set-badge ok">In use</span>}
                </div>
                {codexAppOnly && <p className="hint">The Codex app is set up, but the buttons need the codex command. Install it with npm i -g @openai/codex, run codex login, then check again.</p>}
                {id === 'api' && have === false && <p className="hint">Put ANTHROPIC_API_KEY in server/.env and restart the helper.</p>}
              </label>
            )
          })}
        </div>
      )}
      {typeof state === 'object' && state?.fixed && <p className="hint">ICON_AGENT_BACKEND in server/.env decides this. Remove that line to choose here.</p>}
      {picked && <p className={picked.ok ? 'hint' : 'hint warn'} role="status">{picked.text}</p>}
      {!ready && <Command label="Start it" text="npm run agent" />}
      {!ready && <p className="hint">npm run dev starts it along with the app.</p>}
    </div>
  )

  return (
    <section className="set-agents" aria-labelledby="set-agents">
      <h3 id="set-agents" className="set-title">Agents</h3>
      <p className="hint set-agents-intro">
        Two separate connections. This app can borrow Claude Code, Codex or an API key to draw when you press its buttons. Your coding agent can also open your libraries itself, in its own chat, through Icon Legend's MCP server. One working doesn't set up the other.
      </p>
      {buttonsCard}

      <div className="set-card set-agent">
        <div className="set-agent-head">
          <b>Use Icon Legend from your coding agent</b>
          <span className="set-badge ok">No key needed</span>
          {refresh}
        </div>
        <p className="hint">
          Add Icon Legend once and you can ask Claude Code, Codex, Cursor or Claude Desktop to draw, check and export icons in your libraries from wherever you work.
          {info && (connected.length ? ` Added to: ${connected.map((a) => a.name).join(', ')}.` : ' Not added to any yet.')}
        </p>
        {list === null && <p className="hint">Checking…</p>}
        {typeof list === 'string' && (
          <>
            <p className="hint">Start the helper (npm run dev) to see which agents have it, or add it by hand from this repo:</p>
            <Command label="Build" text={MCP_LINES.build} />
            <Command label="Claude Code" text={MCP_LINES.claude} />
            <Command label="Codex" text={MCP_LINES.codex} />
          </>
        )}
        {info && (
          <ul className="set-agent-list" aria-label="Coding agents">
            {info.agents.map((a) => (
              <AgentRow
                key={`${a.id}-${a.name}`}
                a={a}
                setup={setup}
                built={info.built}
                drawsButtons={(a.id === 'claude-code' && info.helper.using === 'claude') || (a.id === 'codex' && info.helper.using === 'codex')}
                cli={a.id === 'claude-code' ? info.helper.claude : a.id === 'codex' ? info.helper.codex : undefined}
                onCheck={check}
              />
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
