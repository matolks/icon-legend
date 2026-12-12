import { useEffect, useMemo, useRef, useState } from 'react'
import { isBlank } from './core/export'
import { databaseProblem, databaseReady, listLibraries, loadLibrary, type RemoteLibrary } from './database'
import { FirstRun } from './FirstRunCard'
import { NewLibraryDialog } from './NewLibraryDialog'
import { DEFAULT_ID, deleteLibrary, findClashes, importLibraries, readIndex, readLibrary, syncState } from './libraries'
import { LibraryDelete, type DeleteWhere } from './LibraryDelete'
import { parseLibrariesFile } from './core/libraryFile'
import { ExportLibraries, ImportClash } from './LibraryTransfer'
import type { Library } from './core/model'
import { Glyph } from './ProofStrip'
import type { SettingsSection } from './Settings'

/**
 * The first screen: every library in this browser, plus any in the database that aren't here
 * yet. Opening a database one keeps a copy in this browser first.
 */
export function Libraries({ onOpen, onSettings }: { onOpen: (id: string, pull?: Library) => void; onSettings: (section?: SettingsSection) => void }) {
  // Bumped after an import, so the grid reads the browser's libraries again.
  const [version, setVersion] = useState(0)
  const local = useMemo(() => {
    const idx = readIndex(localStorage)
    // The default library first, then the rest by name.
    const libs = [...idx.libs].sort((a, b) => (a.id === DEFAULT_ID ? -1 : b.id === DEFAULT_ID ? 1 : a.name.localeCompare(b.name)))
    return libs.map((l) => ({ entry: l, art: readLibrary(localStorage, l.id).icons.filter((i) => !isBlank(i)).slice(0, 6) }))
  }, [version])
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
      onOpen(r.id, await loadLibrary(r.id))
    } catch (e) {
      setNote((e as Error).message)
    }
  }
  const [making, setMaking] = useState(false)
  const [deleting, setDeleting] = useState<{ id: string; name: string; localCount: number | null } | null>(null)
  const afterDelete = (id: string, where: DeleteWhere) => {
    const name = deleting?.name ?? 'the library'
    if (local.some((l) => l.entry.id === id)) deleteLibrary(localStorage, id)
    if (where === 'everywhere') setRemote((r) => r?.filter((x) => x.id !== id) ?? r)
    setDeleting(null)
    setVersion((v) => v + 1)
    setNote(where === 'everywhere' ? `Deleted “${name}” from this browser and the database.` : `Removed “${name}” from this browser. The database still has it.`)
  }

  // Moving libraries: one file (or several) in, a file or SVGs out.
  const fileRef = useRef<HTMLInputElement>(null)
  const [exporting, setExporting] = useState(false)
  const [pending, setPending] = useState<{ libs: Library[]; names: string[] } | null>(null)
  const finishImport = (libs: Library[], how: 'keep' | 'replace') => {
    const ids = importLibraries(localStorage, libs, how)
    setVersion((v) => v + 1)
    setNote(`Imported ${ids.length === 1 ? `“${libs[0].name || 'a library'}”` : `${ids.length} libraries`}.`)
  }
  const readFiles = async (files: File[]) => {
    if (!files.length) return
    try {
      const libs = (await Promise.all(files.map(async (f) => parseLibrariesFile(await f.text())))).flat()
      const clashes = findClashes(localStorage, libs)
      if (clashes.length) setPending({ libs, names: clashes.map((c) => c.local.name) })
      else finishImport(libs, 'keep')
    } catch (e) {
      setNote(`Couldn’t import: ${(e as Error).message}`)
    }
  }

  return (
    <main className="home libs">
      <div className="home-head">
        <h1>
          Libraries <span>{local.length}</span>
        </h1>
        <span className="libs-actions">
          <button title="Add libraries from a library file" onClick={() => fileRef.current?.click()}>
            Import…
          </button>
          <button title="Download libraries as a file to load back, or as SVGs" onClick={() => setExporting(true)}>
            Export…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])]
              e.target.value = ''
              readFiles(files)
            }}
          />
        </span>
      </div>
      <div className="libs-sub">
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
      {exporting && <ExportLibraries entries={local.map((l) => l.entry)} onClose={() => setExporting(false)} />}
      {pending && (
        <ImportClash names={pending.names} total={pending.libs.length} onPick={(how) => finishImport(pending.libs, how)} onClose={() => setPending(null)} />
      )}
      {making && <NewLibraryDialog defaultName={`Library ${local.length + 1}`} onOpen={(id) => onOpen(id)} onClose={() => setMaking(false)} />}
      {deleting && <LibraryDelete {...deleting} onCancel={() => setDeleting(null)} onDeleted={(where) => afterDelete(deleting.id, where)} />}
      <FirstRun onSettings={onSettings} />
      {note && <p className="hint" role="status">{note}</p>}

      <ul className="home-grid libs-grid">
        <li>
          <button className="home-card home-new" onClick={() => setMaking(true)}>
            <span className="home-art" aria-hidden="true">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                <path d="M12 5v14M5 12h14" />
              </svg>
            </span>
            <span className="home-name">Build library</span>
            <span className="home-meta">From starter sets, or empty</span>
          </button>
        </li>
        {local.map(({ entry, art }) => {
          const inDb = stored.get(entry.id)
          const sync = inDb ? syncState(localStorage, inDb) : null
          return (
            <li key={entry.id} className="lib-cell">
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
                  {inDb && sync?.kind !== 'pull' && <span className="db-tag saved" title="This library is saved in the database too">● {inDb.count} in database</span>}
                </span>
              </button>
              {entry.id !== DEFAULT_ID && (
                <button className="home-x" aria-label={`Delete ${entry.name}`} title="Delete library" onClick={() => setDeleting({ id: entry.id, name: entry.name, localCount: entry.count })}>
                  ×
                </button>
              )}
              {inDb && sync?.kind === 'pull' && (
                <button className="lib-pull" title={`This browser is missing ${sync.missing} of the database’s icons. They’re added; icons already here stay as they are.`} onClick={() => fetchLibrary(inDb)}>
                  Get {sync.missing} from database
                </button>
              )}
            </li>
          )
        })}
        {onlyRemote.map((r) => (
          <li key={r.id}>
            {r.id !== DEFAULT_ID && (
              <button className="home-x" aria-label={`Delete ${r.name}`} title="Delete from the database" onClick={() => setDeleting({ id: r.id, name: r.name, localCount: null })}>
                ×
              </button>
            )}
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
