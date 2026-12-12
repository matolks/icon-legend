import { useEffect, useRef, useState } from 'react'
import { databaseReady, listLibraries, loadLibrary, type RemoteLibrary } from './database'
import { LibraryDelete } from './LibraryDelete'
import { addLibrary, createLibrary, DEFAULT_ID, readIndex, type LibEntry } from './libraries'
import type { Editor } from './store'
import { StyleForm } from './StyleForm'
import { NewLibraryDialog } from './NewLibraryDialog'
import { StylePanel } from './StylePanel'

export type LibraryControls = { open: (id: string) => void; remove: (id: string) => void }

/**
 * The library's name at the top of Home, and its menu: switch to another library, start a
 * new one, rename, duplicate or delete this one. Delete asks first, in its own dialog.
 */
export function LibraryMenu({ ed, libraries }: { ed: Editor; libraries: LibraryControls }) {
  const [open, setOpen] = useState(false)
  const [list, setList] = useState<LibEntry[]>([])
  const [renaming, setRenaming] = useState(false)
  const [name, setName] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [styling, setStyling] = useState(false)
  const [looking, setLooking] = useState(false)
  const [remote, setRemote] = useState<RemoteLibrary[]>([])
  const [remoteNote, setRemoteNote] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const here = ed.library.id!
  const title = ed.library.name || 'My icons'

  useEffect(() => {
    if (!open) return
    const local = readIndex(localStorage).libs
    setList(local)
    setRemoteNote('')
    if (databaseReady)
      listLibraries().then(
        (libs) => setRemote(libs.filter((r) => !local.some((l) => l.id === r.id))),
        (e: Error) => setRemoteNote(`Couldn’t list the database’s libraries: ${e.message}`),
      )
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && close()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const close = () => setOpen(false)

  const [making, setMaking] = useState(false)
  const startNew = () => {
    close()
    setMaking(true)
  }
  const fetchLibrary = async (r: RemoteLibrary) => {
    setRemoteNote(`Loading “${r.name}”…`)
    try {
      libraries.open(addLibrary(localStorage, await loadLibrary(r.id)))
    } catch (e) {
      setRemoteNote((e as Error).message)
    }
  }
  const duplicate = () => libraries.open(createLibrary(localStorage, `${title} copy`, ed.library))

  if (renaming) {
    const done = () => {
      ed.renameLibrary(name)
      setRenaming(false)
    }
    return (
      <input
        className="lib-rename"
        autoFocus
        value={name}
        aria-label="Library name"
        onChange={(e) => setName(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === 'Enter') done()
          if (e.key === 'Escape') setRenaming(false)
        }}
      />
    )
  }

  return (
    <div className="lib-menu" ref={box}>
      <button className="lib-name" aria-haspopup="menu" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} title="Switch library, or rename, copy or delete this one">
        {title}
        <svg viewBox="0 0 10 10" width="12" height="12" aria-hidden="true">
          <path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {making && <NewLibraryDialog defaultName={`Library ${list.length + 1}`} onOpen={libraries.open} onClose={() => setMaking(false)} />}
      {deleting && (
        <LibraryDelete id={here} name={title} localCount={ed.library.icons.length} onCancel={() => setDeleting(false)} onDeleted={() => libraries.remove(here)} />
      )}
      {looking && <StylePanel ed={ed} onClose={() => setLooking(false)} />}
      {styling && (
        <div className="lib-pop">
          <StyleForm ed={ed} onDone={() => setStyling(false)} />
        </div>
      )}
      {open && (
        <div className="lib-pop" role="menu">
          <ul className="lib-list">
            {list.map((l) => (
              <li key={l.id}>
                <button role="menuitemradio" aria-checked={l.id === here} className={l.id === here ? 'on' : ''} onClick={() => (l.id === here ? close() : libraries.open(l.id))}>
                  <span>{l.id === here ? title : l.name}{l.id === DEFAULT_ID && <em className="lib-default"> default</em>}</span>
                  <small>{l.id === here ? ed.library.icons.length : l.count}</small>
                </button>
              </li>
            ))}
          </ul>
          {remote.length > 0 && (
            <>
              <p className="lib-heading">From the database</p>
              <ul className="lib-list">
                {remote.map((r) => (
                  <li key={r.id}>
                    <button role="menuitem" onClick={() => fetchLibrary(r)} title="Keep a copy in this browser and open it">
                      <span>{r.name}</span>
                      <small>{r.count}</small>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {remoteNote && <p className="hint">{remoteNote}</p>}
          <div className="lib-actions">
            <button role="menuitem" onClick={startNew}>Build library…</button>
            <button
              role="menuitem"
              onClick={() => {
                setName(title)
                setRenaming(true)
                close()
              }}
            >
              Rename
            </button>
            <button role="menuitem" onClick={duplicate}>Duplicate</button>
            <button
              role="menuitem"
              onClick={() => {
                close()
                setStyling(true)
              }}
            >
              Sizes and strokes
            </button>
            <button
              role="menuitem"
              onClick={() => {
                close()
                setLooking(true)
              }}
            >
              Style…
            </button>
            {here !== DEFAULT_ID && (
              <button
                role="menuitem"
                className="quiet-danger"
                onClick={() => {
                  close()
                  setDeleting(true)
                }}
              >
                Delete…
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
