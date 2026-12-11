import { useEffect, useRef, useState } from 'react'
import { health } from './agentClient'
import { STARTER_KEY } from './core/starters'
import { useStarterPick } from './StarterPicker'
import { createLibrary, readLibrary, writeLibrary } from './libraries'

const NONE: string[] = []

const EXAMPLES = ['A budgeting app', 'A podcast player', 'A team chat tool', 'An online shop', 'A fitness tracker']

/**
 * Build a library in two steps: name it and say what it's for, then pick starting icons from
 * starter sets (or none). The names go to Add icons in the new library, which draws the first
 * few to settle the look, then the rest to match.
 */
export function NewLibraryDialog({ defaultName, onOpen, onClose }: { defaultName: string; onOpen: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState<1 | 2>(1)
  const [name, setName] = useState(defaultName)
  const [about, setAbout] = useState('')
  const starters = useStarterPick(NONE, about)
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
    // What it's for goes to Claude with every drawing, as the library's notes.
    if (about.trim()) {
      const lib = readLibrary(localStorage, id)
      writeLibrary(localStorage, { ...lib, style: { ...lib.style, about: about.trim() } })
    }
    if (withNames && names.length) sessionStorage.setItem(STARTER_KEY, JSON.stringify({ id, names }))
    dialog.current?.close()
    onOpen(id)
  }

  const steps = [
    { n: 1 as const, label: 'Name it' },
    { n: 2 as const, label: 'Starting icons' },
  ]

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
          <h2 id="newlib-title">Build a library</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        <ol className="gen-steps" aria-label="Steps">
          {steps.map((x) => {
            const state = x.n < step ? 'done' : x.n === step ? 'now' : 'todo'
            return (
              <li key={x.n} className={state} aria-current={state === 'now' ? 'step' : undefined}>
                <button className="gen-step-btn" disabled={state === 'now'} onClick={() => setStep(x.n)}>
                  <span className="gen-num">{state === 'done' ? '✓' : x.n}</span>
                  {x.label}
                  {x.n === 2 && names.length > 0 && <small>{names.length}</small>}
                </button>
              </li>
            )
          })}
        </ol>

        {step === 1 ? (
          <form
            className="newlib-form"
            onSubmit={(e) => {
              e.preventDefault()
              setStep(2)
            }}
          >
            <label className="gen-field">
              <span>Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} autoFocus onFocus={(e) => e.target.select()} />
            </label>
            <label className="gen-field">
              <span>What's it for? (optional)</span>
              <input value={about} placeholder="A budgeting app for couples" onChange={(e) => setAbout(e.target.value)} />
            </label>
            <div className="newlib-examples">
              {EXAMPLES.map((x) => (
                <button type="button" key={x} className={about === x ? 'chip on' : 'chip'} onClick={() => setAbout(about === x ? '' : x)}>
                  {x}
                </button>
              ))}
            </div>
            <p className="gen-lead">Claude reads this with every icon it draws here, and it picks which starter sets to suggest next.</p>
          </form>
        ) : (
          <>
            <p className="gen-lead">Tick the icons to start with{about.trim() ? '. Sets that fit what it’s for come first' : ', or skip and add them later'}. Nothing is drawn until the library opens.</p>
            {starters.view}
            {names.length > 0 && (
              <p className="status">
                Claude draws the first 4 alone so you can settle the look, then the rest to match.
                {helper === false && ' The Claude helper isn’t running yet: set it up in Settings, or create the library empty.'}
              </p>
            )}
          </>
        )}

        <footer className="ex-foot">
          <button onClick={() => create(false)}>Create empty</button>
          <span className="ex-gap" />
          {step === 1 ? (
            <button className="primary" onClick={() => setStep(2)}>
              Next: starting icons
            </button>
          ) : (
            <>
              <button onClick={() => setStep(1)}>Back</button>
              <button className="primary" disabled={!names.length} onClick={() => create(true)}>
                {names.length ? `Build with ${names.length} icons` : 'Pick some names'}
              </button>
            </>
          )}
        </footer>
      </div>
    </dialog>
  )
}
