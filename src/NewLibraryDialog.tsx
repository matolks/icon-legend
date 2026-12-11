import { useEffect, useRef, useState } from 'react'
import { health } from './agentClient'
import { STARTER_KEY } from './core/starters'
import { useStarterPick } from './StarterPicker'
import { createLibrary } from './libraries'

const NONE: string[] = []

/**
 * Start a library empty, or from starter sets: lists of names you tick through. The names go
 * to "Make icons from names" in the new library, which draws a first few to settle the look,
 * then the rest in that style.
 */
export function NewLibraryDialog({ defaultName, onOpen, onClose }: { defaultName: string; onOpen: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(defaultName)
  const starters = useStarterPick(NONE)
  const names = starters.names
  const [helper, setHelper] = useState<boolean | null>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    health().then(
      (h) => setHelper(h.ready),
      () => setHelper(false),
    )
  }, [])

  const create = (withNames: boolean) => {
    const id = createLibrary(localStorage, name.trim() || defaultName)
    if (withNames && names.length) sessionStorage.setItem(STARTER_KEY, JSON.stringify({ id, names }))
    dialog.current?.close()
    onOpen(id)
  }

  return (
    <dialog
      ref={dialog}
      className="export-dialog newlib-dialog"
      aria-labelledby="newlib-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close()
      }}
    >
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="newlib-title">New library</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>×</button>
        </header>

        <label className="gen-field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus onFocus={(e) => e.target.select()} />
        </label>

        {starters.view}

        {names.length > 0 && (
          <p className="status">
            Claude draws these in the new library: the first 4 alone so you can settle the look, then the rest to match. Nothing is added until you keep it.
            {helper === false && ' The Claude helper isn’t running, so set it up in Settings first, or create the library empty.'}
          </p>
        )}

        <footer className="ex-foot">
          <button onClick={() => create(false)}>Create empty</button>
          <span className="ex-gap" />
          <button className="primary" disabled={!names.length} onClick={() => create(true)}>
            {names.length ? `Create and draw ${names.length}` : 'Pick some names'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
