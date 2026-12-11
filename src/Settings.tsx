import { useEffect, useState } from 'react'
import { health, START_HINT, type Health } from './agentClient'
import { databaseProblem, databaseReady, databaseSource, listLibraries, loadLibrary, testConnection, type RemoteLibrary } from './database'
import { clearDbSettings, readDbSettings, writeDbSettings } from './dbSettings'
import { addLibrary, readIndex } from './libraries'

/** Set before a reload so the app comes back to Settings rather than Libraries. */
export const BACK_TO_SETTINGS = 'icon-legend.back-to-settings'

const reconnect = () => {
  sessionStorage.setItem(BACK_TO_SETTINGS, '1')
  location.reload()
}

/**
 * Where the app keeps its connections. The database URL and publishable key can live in this
 * browser (they're meant to be public); the Anthropic key never does, it stays in server/.env.
 */
export function Settings({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <main className="home settings">
      <div className="home-head">
        <h1>Settings</h1>
      </div>
      <DatabaseSection onOpen={onOpen} />
      <AgentSection />
    </main>
  )
}

function DatabaseSection({ onOpen }: { onOpen: (id: string) => void }) {
  const saved = readDbSettings(localStorage)
  const [url, setUrl] = useState(saved?.url ?? (databaseSource.from === 'env' ? databaseSource.url : ''))
  const [key, setKey] = useState(saved?.key ?? '')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [remote, setRemote] = useState<RemoteLibrary[] | null>(null)
  const [listNote, setListNote] = useState('')
  const local = new Set(readIndex(localStorage).libs.map((l) => l.id))

  useEffect(() => {
    if (!databaseReady) return
    listLibraries().then(setRemote, (e: Error) => setListNote(`Couldn’t list the libraries: ${e.message}`))
  }, [])

  const test = async () => {
    setBusy(true)
    setNote('Testing…')
    try {
      const r = await testConnection(url, key)
      setNote(
        r.libraries === null
          ? `Connected. ${r.icons} icons, but no libraries table yet: run supabase/schema.sql in the Supabase SQL editor.`
          : `Connected. ${r.icons} icons in ${r.libraries} ${r.libraries === 1 ? 'library' : 'libraries'}.`,
      )
    } catch (e) {
      setNote(`Couldn’t connect: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }
  const save = () => {
    try {
      writeDbSettings(localStorage, { url, key })
      reconnect()
    } catch (e) {
      setNote((e as Error).message)
    }
  }
  const forget = () => {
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

  const from = databaseSource.from === 'browser' ? 'Settings in this browser' : databaseSource.from === 'env' ? '.env' : null
  return (
    <section className="set-card" aria-labelledby="set-db">
      <h2 id="set-db">Database</h2>
      <p className={databaseReady ? 'set-state ok' : 'set-state'}>
        {databaseReady ? `Connected, using ${from}.` : `Not connected. ${databaseProblem ?? ''}`}
      </p>
      <label className="set-field">
        <span>Project URL</span>
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://abcd1234.supabase.co" spellCheck={false} autoComplete="off" />
      </label>
      <label className="set-field">
        <span>Publishable key</span>
        <input value={key} onChange={(e) => setKey(e.target.value)} placeholder="sb_publishable_… or the anon key" spellCheck={false} autoComplete="off" />
      </label>
      <p className="hint">The publishable (anon) key is safe in a browser. Never paste the secret or service_role key; it's refused. Without anything here, the app uses VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from .env.</p>
      <div className="set-actions">
        <button disabled={busy || !url || !key} onClick={test}>
          Test
        </button>
        <button className="primary" disabled={busy || !url || !key} onClick={save}>
          Save and connect
        </button>
        {databaseSource.from === 'browser' && (
          <button className="quiet-danger" onClick={forget}>
            Forget, use .env
          </button>
        )}
      </div>
      {note && <p className="hint" role="status">{note}</p>}

      {databaseReady && (
        <>
          <h3>Libraries in the database</h3>
          {remote && !remote.length && <p className="hint">None yet. Run supabase/schema.sql if the libraries table is missing.</p>}
          {remote && remote.length > 0 && (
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
          {listNote && <p className="hint" role="status">{listNote}</p>}
        </>
      )}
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
      <h2 id="set-agent">Agent</h2>
      <p className={ok ? 'set-state ok' : 'set-state'}>
        {state === null
          ? 'Checking…'
          : typeof state === 'string'
            ? `Not running. ${state}`
            : state.ready
              ? `Running, using ${state.model}.`
              : `Running, but not ready. ${state.why ?? ''}`}
      </p>
      <p className="hint">
        Ask, Regenerate and Generate use the helper started with <code>npm run agent</code>. It reads ANTHROPIC_API_KEY from server/.env, so the key never reaches the browser. Claude Code and Codex don't need a key: they use the MCP server (see the README).
      </p>
      <div className="set-actions">
        <button onClick={check}>Check again</button>
      </div>
    </section>
  )
}
