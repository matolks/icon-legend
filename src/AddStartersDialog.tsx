import { useEffect, useMemo, useRef, useState } from 'react'
import { STARTER_KEY } from './core/starters'
import { isBlank } from './core/export'
import { readLibrary, type LibEntry } from './libraries'
import { useStarterPick } from './StarterPicker'

/**
 * Starter icons for a library you already have. The names go to "Make icons from names" in
 * that library, which draws them in its style; nothing is added until you keep it.
 */
export function AddStartersDialog({ entries, start, onOpen, onClose }: { entries: LibEntry[]; start?: string; onOpen: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [id, setId] = useState(start ?? entries[0]?.id ?? '')
  const lib = useMemo(() => readLibrary(localStorage, id), [id])
  const existing = useMemo(() => lib.icons.filter((i) => !isBlank(i)).map((i) => i.name), [lib])
  const starters = useStarterPick(existing, [lib.style?.about, lib.style?.notes].filter(Boolean).join(' '))
  const names = starters.names

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const go = () => {
    sessionStorage.setItem(STARTER_KEY, JSON.stringify({ id, names }))
    dialog.current?.close()
    onOpen(id)
  }

  return (
    <dialog
      ref={dialog}
      className="export-dialog newlib-dialog"
      aria-labelledby="starters-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close()
      }}
    >
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="starters-title">Add starter icons</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>×</button>
        </header>

        <label className="gen-field">
          <span>Library</span>
          <select value={id} onChange={(e) => setId(e.target.value)}>
            {entries.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.count})
              </option>
            ))}
          </select>
        </label>

        {starters.view}

        <p className="status">
          {names.length
            ? `Claude draws ${names.length} in this library's style. Names it already has are skipped, and nothing is added until you keep it.`
            : 'Tick a set, or open one to see its names.'}
        </p>

        <footer className="ex-foot">
          <span className="ex-gap" />
          <button onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="primary" disabled={!names.length} onClick={go}>
            {names.length ? `Draw ${names.length}` : 'Pick some names'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
