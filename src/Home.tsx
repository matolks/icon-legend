import { useState } from 'react'
import { isBlank } from './export'
import { sizesOf } from './model'
import { Glyph } from './ProofStrip'
import type { Editor } from './store'

/** Every icon in the library at a glance. Clicking one opens it in the editor. */
export function Home({ ed, onOpen, onNew }: { ed: Editor; onOpen: (id: string) => void; onNew: () => void }) {
  const [query, setQuery] = useState('')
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
          return (
            <li key={i.id} className={i.id === ed.icon.id ? 'current' : undefined}>
              <button className="home-card" onClick={() => onOpen(i.id)}>
                <span className="home-art">
                  {blank ? <span className="home-blank">Empty</span> : <Glyph icon={i} size={i.source} display={48} />}
                </span>
                <span className="home-name">{i.name || 'Untitled'}</span>
                <span className="home-meta" title={`${sizesOf(i).join(', ')} px`}>{sizesOf(i).length} sizes</span>
              </button>
              <button className="home-x" aria-label={`Delete ${i.name || 'Untitled'}`} onClick={() => ed.removeIcon(i.id)}>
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
