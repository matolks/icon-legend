import { useEffect, useRef, useState, type ReactNode } from 'react'
import SCHEMA from '../supabase/schema.sql?raw'
import { addToAgent, agentsStatus, health, setBackend, setModel, type AgentsAnswer, type AgentStatus, type Health } from './agentClient'
import { DEFAULT_API_MODEL, MODEL_ENV, MODEL_OPTIONS, modelLabel, type ModelBackend } from '../server/models'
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
        Paste into the SQL editor and press Run. Safe to run again.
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
                ? 'Your icons stay in this browser. Connect Supabase to sync and back them up.'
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
            <p className="hint">Both are in Supabase › Project Settings › API. Secret keys are refused.</p>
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
      {databaseReady && databaseSource.from === 'env' && <p className="hint">Set in .env. Change VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY there, then restart.</p>}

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
  if (a.tools) return { on: true, pill: 'Connected', note: `Using the tools, last ${when}.` }
  if (a.seen) return { on: true, pill: 'Connected', note: `Connected ${when}. Tools not listed yet.` }
  if (a.configured) return { on: true, pill: 'Added', note: `Added. Start a new ${a.name} session to load it.` }
  if (a.configured === false && cli === false)
    return {
      on: false,
      pill: 'Not added',
      note:
        a.id === 'codex'
          ? `The codex command isn't installed. Run npm i -g @openai/codex for one-click add, or add it by hand.`
          : `Its command isn't installed. Add it by hand.`,
    }
  if (a.configured === false)
    return {
      on: false,
      pill: 'Not added',
      note: drawsButtons
        ? `Signed in and already drawing for this app's buttons. Add it once to use your libraries from ${a.name} too.`
        : `Installed. Add it once to use your libraries there.`,
    }
  return { on: false, pill: 'Not installed', note: 'Not found on this computer.' }
}

/** One more agent, under Other agents: its state, an Add button where the app can run it, and the by-hand setup. */
function AgentRow({ a, setup, built, drawsButtons, cli, onCheck }: { a: AgentStatus; setup: ReturnType<typeof mcpSetup>; built: boolean; drawsButtons: boolean; cli?: boolean; onCheck: () => void }) {
  const line = agentLine(a, drawsButtons, cli)
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState<'busy' | { ok: boolean; text: string } | null>(null)
  const canAdd = (a.id === 'claude-code' || a.id === 'codex') && a.configured === false && cli !== false
  const add = () => {
    setAdding('busy')
    addToAgent(a.id as 'claude-code' | 'codex').then(
      (r) => {
        setAdding({ ok: r.ok, text: r.message })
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
          <button className="set-add" disabled={adding === 'busy'} onClick={add}>
            {adding === 'busy' ? 'Adding…' : 'Add'}
          </button>
        )}
        {a.id !== 'other' && a.configured !== null && (
          <button className="pv-link" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'By hand'}
          </button>
        )}
      </div>
      <p className="hint">{line.note}</p>
      {adding && adding !== 'busy' && <p className={adding.ok ? 'set-flash' : 'hint warn'} role="status">{adding.text}</p>}
      {open && (
        <div className="set-agent-setup">
          {!built && <Command label="First" text={MCP_LINES.build} />}
          {a.id === 'claude-code' && <Command label="Run" text={setup.claude} />}
          {a.id === 'codex' && (
            <>
              <Snippet label="Add to ~/.codex/config.toml" text={setup.codexToml} />
              <Command label="Or run" text={setup.codex} />
              <p className="hint">Then start a new Codex session and check.</p>
              <button onClick={onCheck}>Check Codex</button>
            </>
          )}
          {(a.id === 'cursor' || a.id === 'claude-desktop') && <Snippet label={`Add to ${a.where}`} text={setup.json} />}
          <p className="hint">Then restart {a.name}.</p>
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

/** One setup step: done steps show ticked, the first open one shows what to do. */
export type PlanStep = { id: string; title: string; done: boolean }
/** Where a setup card stands: its state, the pill, one plain line, and the steps. */
export type Plan = { state: 'checking' | 'ready' | 'step' | 'off'; pill: string; line: string; steps: PlanStep[] }

function plan(state: Plan['state'], line: string, steps: PlanStep[] = [], offPill = 'Off'): Plan {
  const left = steps.filter((s) => !s.done).length
  const pill = state === 'checking' ? 'Checking…' : state === 'ready' ? 'Ready' : state === 'off' ? offPill : left === 1 ? 'Needs one step' : `Needs ${left} steps`
  return { state, pill, line, steps }
}

const INSTALL_CLAUDE = 'npm i -g @anthropic-ai/claude-code'
const START = 'npm run agent'

/** The App buttons card: is something drawing, and if not, the one thing to do next. */
export function buttonsPlan(state: Health | string | null, info: AgentsAnswer | null): Plan {
  if (state === null) return plan('checking', 'Checking the helper…')
  if (typeof state === 'string') return plan('off', "The helper isn't running, so these buttons can't draw yet.", [{ id: 'start', title: 'Start the helper', done: false }])
  if (state.ready) {
    const who = state.backend ? BACKEND_NAMES[state.backend] : 'the helper'
    const model = modelText(state)
    return plan('ready', `Drawing with ${who}${model ? ` · ${model}` : ''}.`)
  }
  const running = { id: 'running', title: 'Helper running', done: true }
  const why = state.why ?? 'Nothing can draw yet.'
  if (state.fixed) return plan('step', why, [running, { id: 'env', title: 'Fix ICON_AGENT_BACKEND in server/.env, then restart', done: false }])
  if (!info) return plan('step', why, [running, { id: 'recheck', title: 'Check again', done: false }])
  if (info.helper.claude) return plan('step', why, [running, { id: 'use-claude', title: 'Draw with Claude Code', done: false }])
  if (info.helper.codex) return plan('step', why, [running, { id: 'use-codex', title: 'Draw with Codex', done: false }])
  if (info.helper.key) return plan('step', why, [running, { id: 'use-api', title: 'Draw with your API key', done: false }])
  return plan('step', why, [running, { id: 'install-claude', title: 'Install Claude Code and sign in', done: false }])
}

/** The model in use, in words: its label, or "its default model" for a tool left on its own default. */
export function modelText(h: Health): string {
  const b = h.backend
  if (b && h.models) return b !== 'api' && !h.models[b] ? 'its default model' : modelLabel(b, h.models[b])
  return h.model && h.model !== 'Claude Code' && h.model !== 'Codex' ? h.model : ''
}

/** The model one way draws with: a short list, Other for any name the tool takes, or the server/.env line that sets it. */
function ModelPicker({ backend, h, busy, onPick }: { backend: ModelBackend; h: Health; busy: boolean; onPick: (b: ModelBackend, m: string) => void }) {
  const value = h.models?.[backend] ?? ''
  const options = MODEL_OPTIONS[backend]
  const shown = backend === 'api' && !value ? DEFAULT_API_MODEL : value
  const listed = options.find((o) => o.id === shown)
  const [other, setOther] = useState(!listed)
  const [text, setText] = useState(listed ? '' : value)
  if (h.modelFixed?.[backend])
    return (
      <div className="set-model">
        <div className="set-model-row">
          <span>Model</span>
          <code>{value}</code>
        </div>
        <p className="hint">Set by {MODEL_ENV[backend]} in server/.env. Remove that line to choose here.</p>
      </div>
    )
  return (
    <div className="set-model">
      <label className="set-model-row">
        <span>Model</span>
        <select
          value={other ? 'other' : shown}
          disabled={busy}
          onChange={(e) => {
            if (e.target.value === 'other') return setOther(true)
            setOther(false)
            onPick(backend, e.target.value)
          }}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
          <option value="other">Other…</option>
        </select>
      </label>
      {other ? (
        <form
          className="set-model-other"
          onSubmit={(e) => {
            e.preventDefault()
            onPick(backend, text.trim())
          }}
        >
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={backend === 'codex' ? 'Any model Codex takes' : backend === 'api' ? 'like claude-sonnet-5-5' : 'like opus or claude-opus-5-5'} aria-label="Model name" spellCheck={false} />
          <button type="submit" disabled={busy || !text.trim() || text.trim() === value}>
            Use
          </button>
        </form>
      ) : (
        <p className="hint">{listed?.note}</p>
      )}
    </div>
  )
}

/** Which coding agent to recommend: Claude Code, unless only Codex is on this computer. */
export function mainAgent(info: AgentsAnswer): AgentStatus {
  const claude = info.agents.find((a) => a.id === 'claude-code')
  const codex = info.agents.find((a) => a.id === 'codex')
  if (codex && (!claude || (claude.configured === null && !info.helper.claude && (codex.configured !== null || info.helper.codex)))) return codex
  return claude ?? { id: 'claude-code', name: 'Claude Code', configured: null }
}

/** The Coding agents card, for the recommended agent. */
export function agentsPlan(list: AgentsAnswer | string | null): Plan {
  if (list === null) return plan('checking', 'Checking your agents…')
  if (typeof list === 'string') return plan('off', 'Start the helper to see which agents have Icon Legend.', [{ id: 'start', title: 'Start the helper', done: false }], 'Not checked')
  const a = mainAgent(list)
  const cli = a.id === 'codex' ? list.helper.codex : list.helper.claude
  if (a.seen) return plan('ready', `${a.name} is using your libraries. Last connected ${ago(a.seen)}.`)
  if (a.configured) return plan('ready', `Added to ${a.name}. Open a new ${a.name} session to load it.`)
  const add = { id: 'add', title: `Add Icon Legend to ${a.name}`, done: false }
  const session = { id: 'session', title: `Open a new ${a.name} session`, done: false }
  if (a.configured === false && cli !== false) return plan('step', `${a.name} can't see your libraries yet.`, [{ id: 'installed', title: `${a.name} installed`, done: true }, add, session])
  return plan('step', `${a.name} can't see your libraries yet.`, [{ id: 'install', title: `Install ${a.name}`, done: false }, add, session])
}

/** The numbered steps. Only the first open step shows its action. */
function Steps({ steps, body }: { steps: PlanStep[]; body: (id: string) => ReactNode }) {
  const now = steps.find((s) => !s.done)?.id
  return (
    <ol className="set-plan">
      {steps.map((s, i) => (
        <li key={s.id} className={s.done ? 'done' : s.id === now ? 'now' : 'later'} aria-current={s.id === now ? 'step' : undefined}>
          <span className="set-plan-n" aria-hidden="true">
            {s.done ? '✓' : i + 1}
          </span>
          <div className="set-plan-body">
            <b>{s.title}</b>
            {s.id === now && body(s.id)}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Both setup cards share this frame: title, outcome, one state, steps, then Other options and How this works. */
function SetupCard({ title, badge, outcome, p, onCheck, flash, steps, other, otherLabel, how }: { title: string; badge?: ReactNode; outcome: string; p: Plan; onCheck: () => void; flash: { ok: boolean; text: string } | null; steps: ReactNode; other?: ReactNode; otherLabel?: string; how: ReactNode }) {
  return (
    <div className={`set-card set-agent set-setup is-${p.state}`}>
      <div className="set-agent-head">
        <b>{title}</b>
        {badge}
        <span className={`set-pill ${p.state === 'ready' ? 'on' : p.state === 'checking' ? 'wait' : p.state === 'step' ? 'todo' : 'off'}`}>{p.pill}</span>
        <button className="icon-btn" aria-label={`Check ${title} again`} title="Check again" onClick={onCheck}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5V5h-2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
      <p className="set-outcome">{outcome}</p>
      <p className={`set-state ${p.state}`} role="status">
        {p.state === 'ready' && <span aria-hidden="true">✓ </span>}
        {p.line}
      </p>
      {flash && <p className={flash.ok ? 'set-flash' : 'hint warn'}>{flash.text}</p>}
      {steps}
      {other && (
        <details className="set-more">
          <summary>{otherLabel ?? 'Other options'}</summary>
          <div className="set-more-body">{other}</div>
        </details>
      )}
      <details className="set-more">
        <summary>How this works</summary>
        <div className="set-more-body">{how}</div>
      </details>
    </div>
  )
}

function AgentSection() {
  const [state, setState] = useState<Health | string | null>(null)
  const [list, setList] = useState<AgentsAnswer | string | null>(null)
  const load = (quiet = false) => {
    if (!quiet) {
      setState(null)
      setList(null)
    }
    return Promise.all([health().then(setState, (e: Error) => setState(e.message)), agentsStatus().then(setList, (e: Error) => setList(e.message))])
  }
  const check = () => void load()
  useEffect(check, [])

  // While the helper is off, look again every few seconds, so starting it is all it takes.
  const off = typeof state === 'string'
  useEffect(() => {
    if (!off) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load(true)
    }, 4000)
    return () => clearInterval(t)
  }, [off])

  const [busy, setBusy] = useState<'' | 'pick' | 'add'>('')
  const [drawFlash, setDrawFlash] = useState<{ ok: boolean; text: string } | null>(null)
  const [agentFlash, setAgentFlash] = useState<{ ok: boolean; text: string } | null>(null)
  const pick = (id: string) => {
    setBusy('pick')
    setDrawFlash(null)
    setBackend(id)
      .then(
        (r) => setDrawFlash({ ok: r.ok, text: r.message }),
        (e: Error) => setDrawFlash({ ok: false, text: e.message }),
      )
      .finally(() => {
        setBusy('')
        void load(true)
      })
  }
  const chooseModel = (b: ModelBackend, model: string) => {
    setBusy('pick')
    setDrawFlash(null)
    setModel(b, model)
      .then(
        (r) => setDrawFlash({ ok: r.ok, text: r.message }),
        (e: Error) => setDrawFlash({ ok: false, text: e.message }),
      )
      .finally(() => {
        setBusy('')
        void load(true)
      })
  }
  const info = typeof list === 'object' ? list : null
  const setup = mcpSetup(info?.folder)
  const h = typeof state === 'object' ? state : null

  // App buttons
  const bp = buttonsPlan(state, info)
  const recheck = () => (h && !h.ready ? pick(h.choice ?? 'auto') : check())
  const buttonsBody = (id: string) => {
    if (id === 'start')
      return (
        <>
          <p className="hint">In the icon-legend folder, in a second terminal. This card notices on its own once it's up.</p>
          <Command text={START} />
        </>
      )
    if (id === 'use-claude' || id === 'use-codex' || id === 'use-api') {
      const to = id === 'use-claude' ? 'claude' : id === 'use-codex' ? 'codex' : 'api'
      return (
        <div className="set-actions">
          <button className="primary" disabled={busy === 'pick'} onClick={() => pick(to)}>
            {busy === 'pick' ? 'Switching…' : id === 'use-claude' ? 'Use Claude Code' : id === 'use-codex' ? 'Use Codex' : 'Use API key'}
          </button>
        </div>
      )
    }
    if (id === 'install-claude')
      return (
        <>
          <p className="hint">Install it, run claude once to sign in, then check again. It uses your own plan and limits.</p>
          <Command text={INSTALL_CLAUDE} />
          <div className="set-actions">
            <button className="primary" disabled={busy === 'pick'} onClick={() => pick('auto')}>
              {busy === 'pick' ? 'Checking…' : 'Check again'}
            </button>
          </div>
        </>
      )
    if (id === 'env') return <p className="hint">Set it to api, claude or codex, or take the line out to choose here.</p>
    return (
      <div className="set-actions">
        <button className="primary" onClick={recheck}>
          Check again
        </button>
      </div>
    )
  }
  const picker = h && (
    <>
      <div className="set-agent-list" role="radiogroup" aria-label="Draw with">
        {(['claude', 'auto', 'api', 'codex'] as const).map((id) => {
          const helper = HELPERS.find((x) => x.id === id)
          const have = !helper || !info ? null : helper.have(info.helper)
          const using = id !== 'auto' && h.ready && h.backend === id
          const codexAppOnly = id === 'codex' && info && !info.helper.codex && info.agents.some((a) => a.id === 'codex' && a.configured !== null)
          return (
            <div key={id} className="set-agent-row">
              <label className="set-pick">
                <div className="set-agent-head">
                  <input type="radio" name="draw-with" checked={(h.choice ?? 'auto') === id} disabled={!!h.fixed || busy === 'pick'} onChange={() => pick(id)} />
                  <b>{id === 'auto' ? 'Auto' : helper!.name}</b>
                  {id === 'claude' && <span className="set-tag">Recommended</span>}
                  {id === 'auto' ? <span className="set-how">API key, then Claude Code, then Codex</span> : have !== null && <span className={`set-pill ${have ? 'on' : 'idle'}`}>{have ? helper!.yes : helper!.no}</span>}
                  {using && <span className="set-badge ok">In use</span>}
                </div>
              </label>
              {codexAppOnly && <p className="hint">Needs the codex command: npm i -g @openai/codex, then codex login.</p>}
              {id === 'api' && have === false && <p className="hint">Add ANTHROPIC_API_KEY to server/.env, then restart.</p>}
              {id !== 'auto' && !using && have !== false && <ModelPicker backend={id} h={h} busy={busy === 'pick'} onPick={chooseModel} />}
            </div>
          )
        })}
      </div>
      {h.fixed && <p className="hint">Set by ICON_AGENT_BACKEND in server/.env.</p>}
    </>
  )
  const buttonsCard = (
    <SetupCard
      title="App buttons"
      outcome="Lets Ask Claude and Add icons draw icons for you."
      p={bp}
      onCheck={recheck}
      flash={drawFlash}
      steps={
        bp.steps.length > 0 ? <Steps steps={bp.steps} body={buttonsBody} /> : h?.ready && h.backend && h.models && <ModelPicker key={h.backend} backend={h.backend} h={h} busy={busy === 'pick'} onPick={chooseModel} />
      }
      other={picker || undefined}
      otherLabel="Change who draws"
      how={
        <>
          <p className="hint">The buttons talk to a small helper on your computer. npm run dev starts it with the app; {START} starts it alone.</p>
          <p className="hint">The helper asks Claude Code, Codex or the Anthropic API to draw. Claude Code and Codex use your own sign-in and count toward your limits. An API key stays in server/.env, never in the browser.</p>
          <p className="hint">Each way keeps its own model. The API uses Opus 5.5 unless you pick another; Claude Code and Codex use their own default. ICON_AGENT_MODEL, ICON_AGENT_CLAUDE_MODEL and ICON_AGENT_CODEX_MODEL in server/.env win over the pick here.</p>
        </>
      }
    />
  )

  // Coding agents
  const ap = agentsPlan(list)
  const main = info ? mainAgent(info) : null
  const add = () => {
    if (!main) return
    setBusy('add')
    setAgentFlash(null)
    addToAgent(main.id as 'claude-code' | 'codex')
      .then(
        (r) => setAgentFlash({ ok: r.ok, text: r.message }),
        (e: Error) => setAgentFlash({ ok: false, text: e.message }),
      )
      .finally(() => {
        setBusy('')
        void load(true)
      })
  }
  const agentsBody = (id: string) => {
    if (id === 'start')
      return (
        <>
          <p className="hint">In the icon-legend folder, in a second terminal. Or set it up by hand under How this works.</p>
          <Command text={START} />
        </>
      )
    if (id === 'install')
      return main?.id === 'codex' ? (
        <>
          <p className="hint">Install the codex command, run codex login, then check again.</p>
          <Command text="npm i -g @openai/codex" />
          <div className="set-actions">
            <button onClick={check}>Check again</button>
          </div>
        </>
      ) : (
        <>
          <p className="hint">Install it, run claude once to sign in, then check again.</p>
          <Command text={INSTALL_CLAUDE} />
          <div className="set-actions">
            <button onClick={check}>Check again</button>
          </div>
        </>
      )
    if (id === 'add')
      return (
        <>
          <p className="hint">Runs {main?.id === 'codex' ? 'codex' : 'claude'} mcp add for you. No key needed: it uses {main?.name}'s own sign-in.</p>
          <div className="set-actions">
            <button className="primary" disabled={busy === 'add'} onClick={add}>
              {busy === 'add' ? 'Adding…' : `Add to ${main?.name}`}
            </button>
          </div>
        </>
      )
    return null
  }
  const others = info?.agents.filter((a) => a !== main) ?? []
  const otherAdded = others.filter((a) => agentLine(a).on).map((a) => a.name)
  const agentsCard = (
    <SetupCard
      title="Coding agents"
      badge={<span className="set-badge ok">No key needed</span>}
      outcome="Lets Claude Code or Codex use your icon libraries while you code."
      p={ap}
      onCheck={check}
      flash={agentFlash}
      steps={ap.steps.length > 0 && <Steps steps={ap.steps} body={agentsBody} />}
      other={
        info &&
        others.length > 0 && (
          <ul className="set-agent-list" aria-label="Other agents">
            {others.map((a) => (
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
        )
      }
      otherLabel={`Other agents${otherAdded.length ? ` · added to ${otherAdded.join(', ')}` : ''}`}
      how={
        <>
          <p className="hint">Icon Legend runs as an MCP server. Your agent starts it when it needs icons and reads and saves my-icons.json in this folder. The app only changes an agent's setup when you press Add.</p>
          <p className="hint">By hand, in the icon-legend folder:</p>
          <Command label="Build" text={MCP_LINES.build} />
          <Command label="Claude Code" text={setup.claude} />
          <Command label="Codex" text={setup.codex} />
        </>
      }
    />
  )

  return (
    <section className="set-agents" aria-labelledby="set-agents">
      <h3 id="set-agents" className="set-title">Agents</h3>
      {buttonsCard}
      {agentsCard}
    </section>
  )
}
