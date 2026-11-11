import { useEffect, useState } from 'react'
import { databaseReady, listSaved, statusOf, type SavedIcon } from './database'
import { isBlank } from './export'
import { sizesOf } from './model'
import { Glyph } from './ProofStrip'
import type { Editor } from './store'

type Props = { ed: Editor; onOpen: (id: string) => void; onNew: () => void; onDelete: (id: string) => void; dbVersion: number }

/** Every icon in the library at a glance. Clicking one opens it in the editor. */
export function Home({ ed, onOpen, onNew, onDelete, dbVersion }: Props) {
  const [query, setQuery] = useState('')
  // What's in the database, so stored icons can be marked. Re-read after saves and deletes.
  const [saved, setSaved] = useState<Map<string, SavedIcon> | null>(null)
  useEffect(() => {
    if (!databaseReady) return
    let live = true
    listSaved()
      .then((rows) => live && setSaved(new Map(rows.map((r) => [r.id, r]))))
      .catch(() => live && setSaved(null))
    return () => {
      live = false
    }
  }, [dbVersion])
  const q = query.trim().toLowerCase()
  const icons = ed.library.icons.filter((i) => !q || (i.name || 'untitled').toLowerCase().includes(q))

  return (
    <main className="home">
      <div className="home-head">
        <h1>
          Icons <span>{ed.library.icons.length}</span>
        </h1>
        <input className="search" type="search" placeholder="Find an icon" aria-label="Find an icon" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <ul className="home-grid">
        {!q && (
          <li>
            <button className="home-card home-new" onClick={onNew}>
              <span className="home-art" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span className="home-name">New icon</span>
            </button>
          </li>
        )}
        {icons.map((i) => {
          const blank = isBlank(i)
          const stored = saved?.get(i.id)
          const db = stored ? statusOf(i, stored) : null
          const cls = [i.id === ed.icon.id ? 'current' : '', db === 'saved' ? 'in-db' : db === 'changed' ? 'db-changed' : ''].filter(Boolean).join(' ')
          return (
            <li key={i.id} className={cls || undefined}>
              <button className="home-card" onClick={() => onOpen(i.id)}>
                <span className="home-art">
                  {blank ? <span className="home-blank">Empty</span> : <Glyph icon={i} size={i.source} display={48} />}
                </span>
                <span className="home-name">{i.name || 'Untitled'}</span>
                <span className="home-meta" title={`${sizesOf(i).join(', ')} px`}>
                  {sizesOf(i).length} sizes
                  {db && (
                    <span className={`db-tag ${db}`} title={db === 'saved' ? 'Stored in the database, up to date' : 'In the database, but changed since it was saved'}>
                      {db === 'saved' ? '· in database' : '· changed'}
                    </span>
                  )}
                </span>
              </button>
              <button className="home-x" aria-label={`Delete ${i.name || 'Untitled'}`} onClick={() => onDelete(i.id)}>
                ×
              </button>
            </li>
          )
        })}
      </ul>
      {q && !icons.length && <p className="home-none">No icon is called “{query.trim()}”.</p>}
    </main>
  )
}
