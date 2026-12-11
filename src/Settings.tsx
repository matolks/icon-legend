import { useEffect, useRef, useState } from 'react'
import { health, START_HINT, type Health } from './agentClient'
import { databaseProblem, databaseReady, databaseSource, listLibraries, loadLibrary, testConnection, type RemoteLibrary } from './database'
import { clearDbSettings, writeDbSettings } from './dbSettings'
import { addLibrary, readIndex } from './libraries'

/** Set before a reload so Settings opens again once the app is back. */
export const BACK_TO_SETTINGS = 'icon-legend.back-to-settings'

const reconnect = () => {
  sessionStorage.setItem(BACK_TO_SETTINGS, '1')
  location.reload()
}

const MCP_LINE = 'claude mcp add icon-legend -- node "$PWD/server/dist/mcp.mjs" --library "$PWD/my-icons.json"'

/** The host of a project URL, like abcd1234.supabase.co, to show which database is connected. */
function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

/**
 * Settings, from the gear in the header. The database URL and publishable key can live in this
 * browser (they're meant to be public); the Anthropic key never does, it stays in server/.env.
 */
export function SettingsDialog({ onOpen, onClose }: { onOpen: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  const open = (id: string) => {
    dialog.current?.close()
    onOpen(id)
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
      </div>
    </dialog>
  )
}

function DatabaseSection({ onOpen }: { onOpen: (id: string) => void }) {
  const [adding, setAdding] = useState(false)
  const [url, setUrl] = useState('')
  const [key, setKey] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [remote, setRemote] = useState<RemoteLibrary[] | null>(null)
  const [listNote, setListNote] = useState('')
  const local = new Set(readIndex(localStorage).libs.map((l) => l.id))

  useEffect(() => {
    if (!databaseReady) return
    listLibraries().then(setRemote, (e: Error) => setListNote(`Couldn’t list the libraries: ${e.message}`))
  }, [])

  const run = async (u: string, k: string) => {
    setBusy(true)
    setNote('Testing…')
    try {
      const r = await testConnection(u, k)
      setNote(
        r.libraries === null
          ? `Reached it: ${r.icons} icons, but no libraries table yet. Run supabase/schema.sql in the Supabase SQL editor.`
          : `Reached it: ${r.icons} icons in ${r.libraries} ${r.libraries === 1 ? 'library' : 'libraries'}.`,
      )
      return true
    } catch (e) {
      setNote(`Couldn’t connect: ${(e as Error).message}`)
      return false
    } finally {
      setBusy(false)
    }
  }
  const connect = async () => {
    if (!(await run(url, key))) return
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
  const importLib = async (r: RemoteLibrary) => {
    setListNote(`Importing “${r.name}”…`)
    try {
      onOpen(addLibrary(localStorage, await loadLibrary(r.id)))
    } catch (e) {
      setListNote((e as Error).message)
    }
  }

  return (
    <section className="set-card" aria-labelledby="set-db">
      <div className="set-row">
        <span className={databaseReady ? 'set-dot on' : 'set-dot'} aria-hidden="true" />
        <div className="set-what">
          <h3 id="set-db">Database</h3>
          <p>
            {databaseReady
              ? `Connected to ${hostOf(databaseSource.url)}${databaseSource.from === 'env' ? ', from .env' : ''}.`
              : databaseSource.from === 'none'
                ? 'Not connected. Icons stay in this browser until you connect Supabase.'
                : `Not connected. ${databaseProblem ?? ''}`}
          </p>
        </div>
        {databaseReady ? (
          <div className="set-actions">
            <button disabled={busy} onClick={() => run(databaseSource.url, databaseSource.key)}>
              Test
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
          <label className="set-field">
            <span>Project URL</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcd1234.supabase.co" spellCheck={false} autoComplete="off" autoFocus />
          </label>
          <label className="set-field">
            <span>Publishable key</span>
            <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="sb_publishable_… or the anon key" spellCheck={false} autoComplete="off" />
          </label>
          <p className="hint">Both are in Supabase under Project Settings, API. The publishable key is safe in a browser; a secret or service_role key is refused. Run supabase/schema.sql once first.</p>
          <div className="set-actions">
            <button onClick={() => setAdding(false)}>Cancel</button>
            <button className="primary" disabled={busy || !url || !key} onClick={connect}>
              {busy ? 'Connecting…' : 'Connect'}
            </button>
          </div>
        </div>
      )}
      {databaseReady && databaseSource.from === 'env' && <p className="hint">To change or disconnect it, edit VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env and restart the dev server.</p>}
      {note && <p className="hint" role="status">{note}</p>}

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
                  {local.has(r.id) ? (
                    <button onClick={() => onOpen(r.id)}>Open</button>
                  ) : (
                    <button disabled={!r.count} title={r.count ? 'Keep a copy in this browser and open it' : 'Nothing to import yet'} onClick={() => importLib(r)}>
                      Import
                    </button>
                  )}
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

function AgentSection() {
  const [state, setState] = useState<Health | string | null>(null)
  const check = () => {
    setState(null)
    health().then(setState, (e: Error) => setState(e.message || START_HINT))
  }
  useEffect(check, [])
  const ok = typeof state === 'object' && state?.ready
  return (
    <section className="set-card" aria-labelledby="set-agent">
      <h3 id="set-agent" className="set-title">Agents</h3>

      <div className="set-row">
        <span className="set-dot on" aria-hidden="true" />
        <div className="set-what">
          <b>Claude Code and Codex</b>
          <p>No API key needed. They use Icon Legend through its MCP server and do the thinking themselves. Add it once from this repo:</p>
        </div>
      </div>
      <pre className="set-code">
        <code>{`npm run mcp:build\n${MCP_LINE}`}</code>
      </pre>

      <div className="set-row">
        <span className={ok ? 'set-dot on' : 'set-dot'} aria-hidden="true" />
        <div className="set-what">
          <b>Buttons in this app</b>
          <p>
            Ask, Regenerate and Generate call a small local helper. It needs ANTHROPIC_API_KEY in server/.env and runs with <code>npm run agent</code>. The key never reaches the browser.
          </p>
          <p className={ok ? 'set-state ok' : 'set-state'}>
            {state === null
              ? 'Checking…'
              : typeof state === 'string'
                ? `Not running. ${state}`
                : state.ready
                  ? `Running, using ${state.model}.`
                  : `Running, but not ready. ${state.why ?? ''}`}
          </p>
        </div>
        <button onClick={check}>Check</button>
      </div>
    </section>
  )
}
