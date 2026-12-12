import { useEffect, useMemo, useRef, useState } from 'react'
import { askMake, health } from './agentClient'
import { lookHint } from './core/look'
import { withStyleSizes, type Icon } from './core/model'
import { STARTER_KEY } from './core/starters'
import { DEFAULT_LOOK, inLook, lookToStyle, SAMPLE_NAMES, sampleIcon, samplesIn, type Look } from './core/stylePresets'
import { LookPicker, LookSamples } from './LookPicker'
import { useStarterPick } from './StarterPicker'
import { createLibrary, readLibrary, writeLibrary } from './libraries'

const NONE: string[] = []

const EXAMPLES = ['A budgeting app', 'A podcast player', 'A team chat tool', 'An online shop', 'A fitness tracker']

/**
 * Build a library in three steps: name it and say what it's for, pick a look (with sample icons
 * drawn in it, by the app or by Claude), then pick starting icons from starter sets (or none).
 * The names go to Add icons in the new library, which draws them to match.
 */
export function NewLibraryDialog({ defaultName, onOpen, onClose }: { defaultName: string; onOpen: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [name, setName] = useState(defaultName)
  const [about, setAbout] = useState('')
  const starters = useStarterPick(NONE, about)
  const names = starters.names
  const [helper, setHelper] = useState<boolean | null>(null)
  const [look, setLook] = useState<Look>(DEFAULT_LOOK)
  // Samples Claude drew, kept plain so a new look restyles them at once.
  const [drawn, setDrawn] = useState<Icon[] | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [drawNote, setDrawNote] = useState('')
  const [keepDrawn, setKeepDrawn] = useState(true)
  const samples = useMemo(() => (drawn ? drawn.map((i) => inLook(i, look)) : samplesIn(look)), [drawn, look])

  const drawSamples = async () => {
    setDrawing(true)
    setDrawNote('')
    const style = { ...lookToStyle(look, { sizes: [24] }), about: about.trim() || undefined }
    const ask = lookHint(style, 24)
    const results = await Promise.allSettled(SAMPLE_NAMES.map((n) => askMake({ name: n, size: 24, strokeWidth: look.stroke, ask, count: 1, paint: style.paint })))
    const made = results.flatMap((r, k) => (r.status === 'fulfilled' && r.value.versions[0] ? [sampleIcon(SAMPLE_NAMES[k], r.value.versions[0].shapes, look)] : []))
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
    if (made.length) setDrawn(made)
    setDrawNote(made.length === SAMPLE_NAMES.length ? '' : failed ? `Claude couldn’t draw ${made.length ? 'all of them' : 'them'}: ${(failed.reason as Error).message}` : 'Claude drew fewer than asked.')
    setDrawing(false)
  }

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    health().then(
      (h) => setHelper(h.ready),
      () => setHelper(false),
    )
  }, [])

  const create = (withNames: boolean) => {
    const id = createLibrary(localStorage, name.trim() || defaultName)
    // The look, and what it's for (sent to Claude with every drawing), go in the library's style.
    const lib = readLibrary(localStorage, id)
    const style = { ...lib.style, ...lookToStyle(look, lib.style), about: about.trim() || undefined }
    const kept = drawn && keepDrawn ? samples.map((i) => withStyleSizes(i, style)) : []
    writeLibrary(localStorage, { ...lib, style, icons: [...kept, ...lib.icons] })
    const have = new Set(kept.map((i) => i.name.toLowerCase()))
    const rest = names.filter((n) => !have.has(n.toLowerCase()))
    if (withNames && rest.length) sessionStorage.setItem(STARTER_KEY, JSON.stringify({ id, names: rest }))
    dialog.current?.close()
    onOpen(id)
  }

  const steps = [
    { n: 1 as const, label: 'Name it' },
    { n: 2 as const, label: 'Look' },
    { n: 3 as const, label: 'Starting icons' },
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
                  {x.n === 3 && names.length > 0 && <small>{names.length}</small>}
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
        ) : step === 2 ? (
          <div className="newlib-look">
            <LookPicker look={look} onChange={setLook} />
            <div className="newlib-samples">
              <LookSamples icons={samples} look={look} />
              <div className="newlib-sample-actions">
                <button disabled={drawing || helper === false} onClick={drawSamples} title={helper === false ? 'The Claude helper isn’t running. Set it up in Settings.' : 'Claude draws four samples in this look'}>
                  {drawing ? 'Drawing…' : drawn ? 'Regenerate samples' : 'Draw samples with Claude'}
                </button>
                {drawn && <button onClick={() => setDrawn(null)}>Plain samples</button>}
              </div>
              {drawn && (
                <label className="newlib-keep">
                  <input type="checkbox" checked={keepDrawn} onChange={(e) => setKeepDrawn(e.target.checked)} />
                  <span>Keep these {drawn.length} as the library’s first icons</span>
                </label>
              )}
              <p className="status">
                {drawNote || (drawn ? 'Claude’s samples, in this look. Change a setting and they follow.' : 'Plain samples in this look. Claude can draw its own to show the style better.')}
                {helper === false && ' The Claude helper isn’t running, so only the plain samples show.'}
              </p>
            </div>
          </div>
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
          <button onClick={() => create(false)}>{step === 1 ? 'Create empty' : 'Create without starting icons'}</button>
          <span className="ex-gap" />
          {step === 1 ? (
            <button className="primary" onClick={() => setStep(2)}>
              Next: look
            </button>
          ) : step === 2 ? (
            <>
              <button onClick={() => setStep(1)}>Back</button>
              <button className="primary" onClick={() => setStep(3)}>
                Next: starting icons
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setStep(2)}>Back</button>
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
