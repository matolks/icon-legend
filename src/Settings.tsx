import { useEffect, useRef, useState, type ReactNode } from 'react'
import SCHEMA from '../supabase/schema.sql?raw'
import { addToAgent, agentsStatus, health, setBackend, setModel, type AgentsAnswer, type AgentStatus, type Health } from './agentClient'
import { DEFAULT_API_MODEL, MODEL_ENV, MODEL_OPTIONS, modelLabel, type ModelBackend, type ModelOption } from '../server/models'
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

type Flash = { ok: boolean; text: string }
type Line = { on: boolean; pill: string; note: string; action?: 'add' | 'fix' }

const INSTALL_CLAUDE = 'npm i -g @anthropic-ai/claude-code'
const INSTALL_CODEX = 'npm i -g @openai/codex'
const START = 'npm run agent'

/**
 * How one agent's row reads: its pill, one line, and the one button it offers, if any.
 * drawsButtons: it already draws for the app's buttons. cli: whether its command runs here.
 * built: whether this folder's MCP server is built.
 */
export function agentLine(a: AgentStatus, drawsButtons = false, cli?: boolean, built = true): Line {
  const runs = (a.id === 'claude-code' || a.id === 'codex') && cli !== false
  const when = a.seen ? ago(a.seen) : ''
  if (a.configured && a.stale)
    return { on: false, pill: 'Needs a fix', note: `Set up from another copy of icon-legend, so it reads those icons.${runs ? ' Fix points it at this one.' : ' Add it again by hand.'}`, action: runs ? 'fix' : undefined }
  if (a.configured && !built && a.id !== 'other')
    return { on: false, pill: 'Needs a fix', note: `Added, but the MCP server isn't built in this folder.${runs ? ' Fix builds it.' : ' Run npm run mcp:build.'}`, action: runs ? 'fix' : undefined }
  if (a.tools) return { on: true, pill: 'Connected', note: `Using the tools, last ${when}.` }
  if (a.seen) return { on: true, pill: 'Connected', note: `Connected ${when}. Tools not listed yet.` }
  if (a.configured) return { on: true, pill: 'Added', note: `Start a new ${a.name} session to load it.` }
  // No config file yet, but the command runs: it's installed, and Add makes the file.
  if (a.configured === false || (a.configured === null && cli)) {
    if (cli === false)
      return {
        on: false,
        pill: 'Not added',
        note: a.id === 'codex' ? `The codex command isn't installed. Run ${INSTALL_CODEX} for one-tap Add, or add it by hand.` : `The claude command isn't installed. Add it by hand.`,
      }
    return {
      on: false,
      pill: 'Not added',
      note: drawsButtons ? `Already drawing for the app's buttons. Add it to use your libraries from ${a.name} too.` : runs ? 'Add it once to use your libraries there.' : 'Add it by hand under Setup.',
      action: runs ? 'add' : undefined,
    }
  }
  return { on: false, pill: 'Not installed', note: 'Not found on this computer.' }
}

/** "Claude Code", "Claude Code and Codex", "Cursor, Codex and Claude Code". */
const names = (rows: { name: string }[]) => (rows.length < 2 ? (rows[0]?.name ?? '') : `${rows.slice(0, -1).map((r) => r.name).join(', ')} and ${rows[rows.length - 1].name}`)

/** Whether the app can run an agent's own command, for Add and Fix. */
const cliFor = (a: AgentStatus, info: AgentsAnswer) => (a.id === 'claude-code' ? info.helper.claude : a.id === 'codex' ? info.helper.codex : undefined)

/** The rows worth showing: Claude Code and Codex always, others once they're on this computer. */
export function agentRows(info: AgentsAnswer): AgentStatus[] {
  return info.agents.filter((a) => a.id === 'claude-code' || a.id === 'codex' || a.configured !== null || a.seen)
}

/** One setup step: done steps show ticked, the first open one shows what to do. */
export type PlanStep = { id: string; title: string; done: boolean }
/** Where a setup card stands: its state, the pill, one plain line, and any steps left. */
export type Plan = { state: 'checking' | 'ready' | 'step' | 'off'; pill: string; line: string; steps: PlanStep[] }

function plan(state: Plan['state'], line: string, steps: PlanStep[] = [], offPill = 'Off'): Plan {
  const left = steps.filter((s) => !s.done).length
  const pill = state === 'checking' ? 'Checking…' : state === 'ready' ? 'Ready' : state === 'off' ? offPill : left > 1 ? `Needs ${left} steps` : 'Needs a step'
  return { state, pill, line, steps }
}

/** The model in use, in words: its label, or "default model" for a tool left on its own default. */
export function modelText(h: Health): string {
  const b = h.backend
  if (b && h.models) return b !== 'api' && !h.models[b] ? 'default model' : modelLabel(b, h.models[b])
  return h.model && h.model !== 'Claude Code' && h.model !== 'Codex' ? h.model : ''
}

const SHORT: Record<string, string> = { api: 'your API key', claude: 'Claude Code', codex: 'Codex' }

/** The App buttons card: one line on who draws, and steps only when the choices above can't fix it. */
export function buttonsPlan(state: Health | string | null, info: AgentsAnswer | null): Plan {
  if (state === null) return plan('checking', 'Checking the helper…')
  if (typeof state === 'string') return plan('off', "The helper isn't running, so these buttons can't draw yet.", [{ id: 'start', title: 'Start the helper', done: false }])
  if (state.ready) {
    const who = state.backend ? SHORT[state.backend] : 'the helper'
    const model = modelText(state)
    return plan('ready', `${state.choice === 'auto' ? 'Auto picked' : 'Drawing with'} ${who}${model ? ` · ${model}` : ''}.`)
  }
  const running = { id: 'running', title: 'Helper running', done: true }
  const why = state.why ?? 'Nothing can draw yet.'
  if (state.fixed) return plan('step', why, [running, { id: 'env', title: 'Fix ICON_AGENT_BACKEND in server/.env, then restart', done: false }])
  // Something else can draw: the choices above are the fix.
  if (!info || info.helper.claude || info.helper.codex || info.helper.key) return plan('step', why)
  return plan('step', why, [running, { id: 'install-claude', title: 'Install Claude Code and sign in', done: false }])
}

/** The Coding agents card's one line, over every agent's row. */
export function agentsPlan(list: AgentsAnswer | string | null): Plan {
  if (list === null) return plan('checking', 'Checking your agents…')
  if (typeof list === 'string') return plan('off', 'Start the helper to see which agents have Icon Legend.', [{ id: 'start', title: 'Start the helper', done: false }], 'Not checked')
  const rows = agentRows(list)
  const fix = rows.filter((a) => agentLine(a, false, cliFor(a, list), list.built).action === 'fix' || (a.configured && a.stale))
  if (fix.length) return plan('step', `${names(fix)} ${fix.length > 1 ? 'need' : 'needs'} a fix.`)
  const live = rows.filter((a) => a.seen)
  if (live.length) return plan('ready', `${names(live)} ${live.length > 1 ? 'are' : 'is'} using your libraries.`)
  const added = rows.filter((a) => a.configured)
  if (added.length === 1) return plan('ready', `Added to ${added[0].name}. Start a new ${added[0].name} session to load it.`)
  if (added.length) return plan('ready', `Added to ${names(added)}. Start a new session in each to load it.`)
  const can = rows.filter((a) => agentLine(a, false, cliFor(a, list), list.built).action === 'add')
  if (can.length) return plan('step', `No agent has Icon Legend yet. Press Add on ${can[0].name}.`)
  return plan('step', 'Install Claude Code or Codex, then add Icon Legend to it.')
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

/** Both setup cards share this frame: title, outcome, the controls, one status line, then How this works. */
function SetupCard({ title, badge, outcome, p, line, onCheck, error, children, how }: { title: string; badge?: ReactNode; outcome: string; p: Plan; line?: string; onCheck: () => void; error?: string; children?: ReactNode; how: ReactNode }) {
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
      {children}
      <p className={`set-state ${p.state}`} role="status">
        {p.state === 'ready' && !line && <span aria-hidden="true">✓ </span>}
        {line ?? p.line}
      </p>
      {error && <p className="hint warn">{error}</p>}
      <details className="set-more">
        <summary>How this works</summary>
        <div className="set-more-body">{how}</div>
      </details>
    </div>
  )
}

/** Who draws for the app's buttons, in the order they're offered. */
export const CHOICES = [
  { id: 'claude', name: 'Claude Code', tip: 'Draws with Claude Code on your own sign-in. Counts toward your plan.' },
  { id: 'codex', name: 'Codex', tip: 'Draws with Codex on your own sign-in. Counts toward your plan.' },
  { id: 'api', name: 'API key', tip: 'Draws with the Anthropic API key in server/.env. Billed to that key.' },
  { id: 'auto', name: 'Auto', tip: 'Your API key if set, else Claude Code, else Codex.' },
] as const

/** Why a choice can't be picked right now, in a few words, or '' when it can. */
export function choiceBlock(id: string, h: Health, info: AgentsAnswer | null): string {
  if (h.fixed && (h.choice ?? 'auto') !== id) return 'ICON_AGENT_BACKEND in server/.env decides this. Remove that line to choose here.'
  if (!info) return ''
  const { claude, codex, key } = info.helper
  if (id === 'claude' && !claude) return `Claude Code isn't installed. Run ${INSTALL_CLAUDE}, then run claude once to sign in.`
  if (id === 'codex' && !codex) return `The codex command isn't installed. Run ${INSTALL_CODEX}, then codex login.`
  if (id === 'api' && !key) return 'No API key. Add ANTHROPIC_API_KEY to server/.env, then restart the helper.'
  if (id === 'auto' && !claude && !codex && !key) return 'Nothing to pick from yet. Install Claude Code or add an API key.'
  return ''
}

/** Options in their groups: ungrouped first, then each group in the order it first appears. */
function groupOptions(options: ModelOption[]) {
  const groups: { label: string; items: ModelOption[] }[] = []
  for (const o of options) {
    const label = o.group ?? ''
    const g = groups.find((x) => x.label === label)
    if (g) g.items.push(o)
    else groups.push({ label, items: [o] })
  }
  return groups.sort((a, b) => (a.label ? 1 : 0) - (b.label ? 1 : 0))
}

/**
 * The model the drawing way in use takes: a list, Other for any name the tool takes, or the
 * server/.env line that sets it. Keyed by backend and value, so it never shows a stale pick.
 */
export function ModelPicker({ backend, h, busy, onPick }: { backend: ModelBackend; h: Health; busy: boolean; onPick: (b: ModelBackend, m: string) => void }) {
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
        <p className="hint">Set by {MODEL_ENV[backend]} in server/.env. Take that line out to choose here.</p>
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
          {groupOptions(options).map((g) =>
            g.label ? (
              <optgroup key={g.label} label={g.label}>
                {g.items.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            ) : (
              g.items.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))
            ),
          )}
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
          <input autoFocus={!!listed} value={text} onChange={(e) => setText(e.target.value)} placeholder={backend === 'codex' ? 'Any model Codex takes' : backend === 'api' ? 'like claude-sonnet-5-5' : 'like opus or claude-opus-5-5'} aria-label="Model name" spellCheck={false} />
          <button type="submit" disabled={busy || !text.trim() || text.trim() === value}>
            Use
          </button>
        </form>
      ) : (
        listed?.note && <p className="hint">{listed.note}</p>
      )}
    </div>
  )
}

/** One agent: its state, one line, and a single Add or Fix button. Setup by hand stays folded away. */
function AgentRow({ a, line, setup, built, busy, flash, onAct }: { a: AgentStatus; line: Line; setup: ReturnType<typeof mcpSetup>; built: boolean; busy: boolean; flash?: Flash; onAct: () => void }) {
  const [open, setOpen] = useState(false)
  const notInstalled = a.configured === null && !line.action && !line.on
  return (
    <li className="set-agent-row">
      <div className="set-agent-head">
        <b>{a.name}</b>
        <span className={`set-pill ${line.on ? 'on' : notInstalled ? 'idle' : line.action === 'fix' ? 'todo' : 'off'}`}>{line.pill}</span>
        {line.action && (
          <button className={`set-add${line.action === 'add' ? ' primary' : ''}`} disabled={busy} onClick={onAct}>
            {busy ? (line.action === 'fix' ? 'Fixing…' : 'Adding…') : line.action === 'fix' ? 'Fix' : 'Add'}
          </button>
        )}
        {a.id !== 'other' && (
          <button className="pv-link" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Hide' : 'Setup'}
          </button>
        )}
      </div>
      {flash ? (
        <p className={flash.ok ? 'hint ok' : 'hint warn'} role="status">
          {flash.text}
        </p>
      ) : (
        <p className="hint">{line.note}</p>
      )}
      {open && (
        <div className="set-agent-setup">
          {notInstalled && a.id === 'claude-code' && <Command label="Install" text={INSTALL_CLAUDE} />}
          {(notInstalled || line.note.includes(INSTALL_CODEX)) && a.id === 'codex' && <Command label="Install" text={INSTALL_CODEX} />}
          {!built && <Command label="Build" text={MCP_LINES.build} />}
          {a.id === 'claude-code' && <Command label="Add by hand" text={setup.claude} />}
          {a.id === 'codex' && (
            <>
              <Command label="Add by hand" text={setup.codex} />
              <Snippet label="Or add to ~/.codex/config.toml" text={setup.codexToml} />
            </>
          )}
          {(a.id === 'cursor' || a.id === 'claude-desktop') && <Snippet label={`Add to ${a.where}`} text={setup.json} />}
          <p className="hint">Then start a new {a.name} session.</p>
        </div>
      )}
    </li>
  )
}

function AgentSection() {
  const [state, setState] = useState<Health | string | null>(null)
  const [list, setList] = useState<AgentsAnswer | string | null>(null)
  const [checking, setChecking] = useState(false)
  // Looks again without clearing what's on screen, so nothing flickers or loses its place.
  const load = () => Promise.all([health().then(setState, (e: Error) => setState(e.message)), agentsStatus().then(setList, (e: Error) => setList(e.message))])
  const check = () => {
    setChecking(true)
    void load().finally(() => setChecking(false))
  }
  useEffect(() => void load(), [])

  // While the helper is off, look every few seconds, so starting it is all it takes.
  const off = typeof state === 'string'
  useEffect(() => {
    if (!off) return
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') void load()
    }, 4000)
    return () => clearInterval(t)
  }, [off])
  // Back from a terminal (an install, a sign-in, an mcp add by hand): look again.
  useEffect(() => {
    const back = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => {
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
    }
  }, [])

  const info = typeof list === 'object' ? list : null
  const setup = mcpSetup(info?.folder)
  const h = typeof state === 'object' ? state : null

  // App buttons: one tap on a choice switches, applies and re-checks.
  const [pending, setPending] = useState<string | null>(null)
  const [drawError, setDrawError] = useState('')
  const choice = pending ?? h?.choice ?? 'auto'
  const pick = (id: string) => {
    if (!h || pending) return
    const blocked = choiceBlock(id, h, info)
    if (blocked) return setDrawError(blocked)
    setDrawError('')
    setPending(id)
    if (id === h.choice) setChecking(true)
    setBackend(id)
      .then(
        (r) => !r.ok && setDrawError(r.message),
        (e: Error) => setDrawError(e.message),
      )
      .then(load)
      .finally(() => {
        setPending(null)
        setChecking(false)
      })
  }
  const chooseModel = (b: ModelBackend, model: string) => {
    setDrawError('')
    setPending(h?.choice ?? 'auto')
    setModel(b, model)
      .then(
        (r) => !r.ok && setDrawError(r.message),
        (e: Error) => setDrawError(e.message),
      )
      .then(load)
      .finally(() => setPending(null))
  }
  const bp = checking ? { ...buttonsPlan(state, info), pill: 'Checking…', state: 'checking' as const } : buttonsPlan(state, info)
  const pendingName = pending && pending !== h?.choice ? CHOICES.find((c) => c.id === pending)?.name : null
  // A drawing way that can't draw yet gets the helper to look again, so an install is picked up.
  const recheck = () => (h && !h.ready && !h.fixed ? pick(h.choice ?? 'auto') : check())
  const buttonsBody = (id: string) => {
    if (id === 'start')
      return (
        <>
          <p className="hint">In the icon-legend folder, in a second terminal. This card notices on its own once it's up.</p>
          <Command text={START} />
        </>
      )
    if (id === 'install-claude')
      return (
        <>
          <p className="hint">Install it, run claude once to sign in, then check again. It uses your own plan and limits.</p>
          <Command text={INSTALL_CLAUDE} />
        </>
      )
    if (id === 'env') return <p className="hint">Set it to api, claude or codex, or take the line out to choose here.</p>
    return null
  }
  const modelFor = h?.ready && !pendingName ? h.backend : null
  const buttonsCard = (
    <SetupCard
      title="App buttons"
      outcome="Lets Ask Claude and Add icons draw icons for you."
      p={bp}
      line={pendingName ? `Switching to ${pendingName}…` : undefined}
      onCheck={recheck}
      error={drawError}
      how={
        <>
          <p className="hint">The buttons talk to a small helper on your computer. npm run dev starts it with the app; {START} starts it alone.</p>
          <p className="hint">Claude Code and Codex draw on your own sign-in and count toward your plan. Auto takes your API key if there is one, else Claude Code, else Codex.</p>
          <p className="hint">To draw with an API key, add it to server/.env and restart the helper. It stays there, never in the browser:</p>
          <Command text="ANTHROPIC_API_KEY=sk-ant-…" />
          <p className="hint">Each way keeps its own model. These lines in server/.env win over the pick here: {MODEL_ENV.api} (API key), {MODEL_ENV.claude} (Claude Code), {MODEL_ENV.codex} (Codex). Which Codex models work can depend on your ChatGPT plan.</p>
        </>
      }
    >
      {h && (
        <div className="set-choice" role="radiogroup" aria-label="Draw with">
          {CHOICES.map((c) => {
            const blocked = choiceBlock(c.id, h, info)
            const on = choice === c.id
            return (
              <button key={c.id} role="radio" aria-checked={on} aria-disabled={!!blocked || undefined} className={`${on ? 'on' : ''}${blocked ? ' blocked' : ''}`} title={blocked || c.tip} disabled={!!pending && !on} onClick={() => !on && pick(c.id)}>
                {c.name}
              </button>
            )
          })}
        </div>
      )}
      {h && modelFor && <ModelPicker key={`${modelFor}:${h.models?.[modelFor] ?? ''}`} backend={modelFor} h={h} busy={!!pending} onPick={chooseModel} />}
      {bp.steps.length > 0 && <Steps steps={bp.steps} body={buttonsBody} />}
    </SetupCard>
  )

  // Coding agents: one row each, with one Add or Fix button.
  const ap = checking ? { ...agentsPlan(list), pill: 'Checking…', state: 'checking' as const } : agentsPlan(list)
  const [acting, setActing] = useState('')
  const [rowFlash, setRowFlash] = useState<Record<string, Flash>>({})
  const act = (a: AgentStatus, fix: boolean) => {
    setActing(a.id)
    setRowFlash(({ [a.id]: _, ...rest }) => rest)
    addToAgent(a.id as 'claude-code' | 'codex', fix)
      .then(
        (r) => setRowFlash((f) => ({ ...f, [a.id]: { ok: r.ok, text: r.message } })),
        (e: Error) => setRowFlash((f) => ({ ...f, [a.id]: { ok: false, text: e.message } })),
      )
      .then(load)
      .finally(() => setActing(''))
  }
  const agentsCard = (
    <SetupCard
      title="Coding agents"
      badge={<span className="set-badge ok">No key needed</span>}
      outcome="Lets Claude Code or Codex use your icon libraries while you code."
      p={ap}
      onCheck={check}
      how={
        <>
          <p className="hint">Icon Legend runs as an MCP server. Your agent starts it when it needs icons and reads and saves my-icons.json in this folder. The app only changes an agent's setup when you press Add or Fix, and then through the agent's own mcp command.</p>
          <p className="hint">By hand, in the icon-legend folder:</p>
          <Command label="Build" text={MCP_LINES.build} />
          <Command label="Claude Code" text={setup.claude} />
          <Command label="Codex" text={setup.codex} />
          <Snippet label="Cursor, Claude Desktop and others" text={setup.json} />
        </>
      }
    >
      {typeof list === 'string' && <Steps steps={ap.steps} body={() => <Command text={START} />} />}
      {info && (
        <ul className="set-agent-list" aria-label="Agents">
          {agentRows(info).map((a) => {
            const cli = cliFor(a, info)
            const line = agentLine(a, (a.id === 'claude-code' && info.helper.using === 'claude') || (a.id === 'codex' && info.helper.using === 'codex'), cli, info.built)
            return <AgentRow key={`${a.id}-${a.name}`} a={a} line={line} setup={setup} built={info.built} busy={acting === a.id} flash={rowFlash[a.id]} onAct={() => act(a, line.action === 'fix')} />
          })}
        </ul>
      )}
    </SetupCard>
  )

  return (
    <section className="set-agents" aria-labelledby="set-agents">
      <h3 id="set-agents" className="set-title">Agents</h3>
      {buttonsCard}
      {agentsCard}
    </section>
  )
}
