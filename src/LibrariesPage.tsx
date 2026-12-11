import { useEffect, useMemo, useState } from 'react'
import { isBlank } from './core/export'
import { databaseProblem, databaseReady, listLibraries, loadLibrary, type RemoteLibrary } from './database'
import { FirstRun } from './FirstRun'
import { addLibrary, createLibrary, DEFAULT_ID, readIndex, readLibrary } from './libraries'
import { Glyph } from './ProofStrip'
import type { SettingsSection } from './Settings'

/**
 * The first screen: every library in this browser, plus any in the database that aren't here
 * yet. Opening a database one keeps a copy in this browser first.
 */
export function Libraries({ onOpen, onSettings }: { onOpen: (id: string) => void; onSettings: (section?: SettingsSection) => void }) {
  const local = useMemo(() => {
    const idx = readIndex(localStorage)
    // The default library first, then the rest by name.
    const libs = [...idx.libs].sort((a, b) => (a.id === DEFAULT_ID ? -1 : b.id === DEFAULT_ID ? 1 : a.name.localeCompare(b.name)))
    return libs.map((l) => ({ entry: l, art: readLibrary(localStorage, l.id).icons.filter((i) => !isBlank(i)).slice(0, 6) }))
  }, [])
  const [remote, setRemote] = useState<RemoteLibrary[] | null>(null)
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!databaseReady) return
    listLibraries().then(setRemote, (e: Error) => setNote(`Couldn’t list the database’s libraries: ${e.message}`))
  }, [])

  const stored = new Map((remote ?? []).map((r) => [r.id, r]))
  const onlyRemote = (remote ?? []).filter((r) => !local.some((l) => l.entry.id === r.id))

  const fetchLibrary = async (r: RemoteLibrary) => {
    setNote(`Loading “${r.name}”…`)
    try {
      onOpen(addLibrary(localStorage, await loadLibrary(r.id)))
    } catch (e) {
      setNote((e as Error).message)
    }
  }
  const startNew = () => onOpen(createLibrary(localStorage, `Library ${local.length + 1}`))

  return (
    <main className="home libs">
      <div className="home-head">
        <h1>
          Libraries <span>{local.length}</span>
        </h1>
        <p className="libs-db">
          {databaseReady ? (
            <>Database connected.</>
          ) : (
            <>
              No database. {databaseProblem}{' '}
              <button className="pv-link" onClick={() => onSettings('database')}>
                Set it up
              </button>
            </>
          )}
        </p>
      </div>
      <FirstRun onSettings={onSettings} />
      {note && <p className="hint" role="status">{note}</p>}

      <ul className="home-grid libs-grid">
        <li>
          <button className="home-card home-new" onClick={startNew}>
            <span className="home-art" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span className="home-name">New library</span>
          </button>
        </li>
        {local.map(({ entry, art }) => {
          const inDb = stored.get(entry.id)
          return (
            <li key={entry.id}>
              <button className="home-card" onClick={() => onOpen(entry.id)}>
                <span className="home-art lib-art">
                  {art.length ? art.map((i) => <Glyph key={i.id} icon={i} size={i.source} display={24} />) : <span className="home-blank">Empty</span>}
                </span>
                <span className="home-name">{entry.name}</span>
                <span className="home-meta">
                  <span>
                    {entry.count} {entry.count === 1 ? 'icon' : 'icons'}
                  </span>
                  {entry.id === DEFAULT_ID && <span className="lib-badge">default</span>}
                  {inDb && <span className="db-tag saved" title="This library is saved in the database too">● {inDb.count} in database</span>}
                </span>
              </button>
            </li>
          )
        })}
        {onlyRemote.map((r) => (
          <li key={r.id}>
            <button className="home-card lib-remote" onClick={() => fetchLibrary(r)} title="Import a copy into this browser and open it">
              <span className="home-art lib-art">
                <span className="home-blank">In the database</span>
              </span>
              <span className="home-name">{r.name}</span>
              <span className="home-meta">
                <span>
                  {r.count} {r.count === 1 ? 'icon' : 'icons'}
                </span>
                <span className="lib-badge">import</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
