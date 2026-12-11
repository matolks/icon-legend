import { useEffect, useMemo, useRef, useState } from 'react'
import { health } from './agentClient'
import { namesToDraw, STARTER_KEY, STARTER_SETS, starterNames } from './core/starters'
import { parseTitles } from './generate'
import { createLibrary } from './libraries'

/**
 * Start a library empty, or from starter sets: lists of names you tick through. The names go
 * to "Make icons from names" in the new library, which draws a first few to settle the look,
 * then the rest in that style.
 */
export function NewLibraryDialog({ defaultName, onOpen, onClose }: { defaultName: string; onOpen: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name, setName] = useState(defaultName)
  const [sets, setSets] = useState<string[]>([])
  const [off, setOff] = useState<Set<string>>(new Set())
  const [own, setOwn] = useState('')
  const [helper, setHelper] = useState<boolean | null>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    health().then(
      (h) => setHelper(h.ready),
      () => setHelper(false),
    )
  }, [])

  const listed = useMemo(() => starterNames(sets), [sets])
  const ticked = listed.filter((n) => !off.has(n))
  const names = namesToDraw(ticked, parseTitles(own), [])

  const toggleSet = (id: string) => setSets((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))
  const toggleName = (n: string) =>
    setOff((now) => {
      const next = new Set(now)
      if (!next.delete(n)) next.add(n)
      return next
    })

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

        <div className="gen-field">
          <span>Start with a set (optional)</span>
          <div className="starter-sets" role="group" aria-label="Starter sets">
            {STARTER_SETS.map((s) => (
              <button key={s.id} className={sets.includes(s.id) ? 'starter on' : 'starter'} aria-pressed={sets.includes(s.id)} title={s.blurb} onClick={() => toggleSet(s.id)}>
                {s.name} <small>{s.names.length}</small>
              </button>
            ))}
          </div>
        </div>

        {listed.length > 0 && (
          <div className="gen-field">
            <span>
              {ticked.length} of {listed.length} ticked. Untick what you don’t need.
            </span>
            <ul className="starter-names">
              {listed.map((n) => (
                <li key={n}>
                  <label>
                    <input type="checkbox" checked={!off.has(n)} onChange={() => toggleName(n)} />
                    {n}
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}

        <label className="gen-field">
          <span>Your own names, one per line (optional)</span>
          <textarea rows={3} value={own} placeholder={'Invoice\nTeam calendar'} onChange={(e) => setOwn(e.target.value)} />
        </label>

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
