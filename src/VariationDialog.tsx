import { useEffect, useRef, useState } from 'react'
import { paintOf } from './core/paint'
import { AgentError, askMake, type Draft } from './agentClient'
import { lookHint } from './core/look'
import { shapesFor, type Icon } from './core/model'
import { findRepeat, rootId, VARIATIONS } from './core/repeats'
import { pickSiblings } from './core/siblings'
import type { Editor } from './store'
import { Thumb } from './Thumb'

const HOW: Record<string, string> = {
  off: 'the "off" or disabled version: the same drawing with one diagonal slash through it',
  filled: 'the filled version: closed shapes filled solid, same outline',
  outline: 'the outline version: no filled shapes, same silhouette',
  plus: 'with a small plus badge in the bottom right corner',
  minus: 'with a small minus badge in the bottom right corner',
  check: 'with a small check badge in the bottom right corner',
  alert: 'with a small exclamation badge in the top right corner',
  dot: 'with a small notification dot in the top right corner',
}

/**
 * Make a variation of an icon on purpose: Bell off, Bell filled, Bell with a dot. It's linked
 * to the original, grouped under it, and left out of the repeat check. Claude draws three to
 * pick from, or it starts as a copy to change by hand.
 */
export function VariationDialog({ ed, icon, onClose, say }: { ed: Editor; icon: Icon; onClose: () => void; say: (m: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const root = ed.library.icons.find((i) => i.id === rootId(icon, ed.library)) ?? icon
  const base = root.name || 'Untitled'
  const [kind, setKind] = useState('off')
  const [own, setOwn] = useState('')
  const word = own.trim() || kind
  const name = `${base} ${word}`
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [pick, setPick] = useState(0)
  const stop = useRef<AbortController | null>(null)
  const size = icon.source
  const strokeWidth = icon.variants[size].strokeWidth
  const shapes = shapesFor(icon, size)
  const repeat = findRepeat(name, ed.library, { variantOf: root.id })

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    return () => stop.current?.abort()
  }, [])

  const draw = async () => {
    setBusy(true)
    setError('')
    setDrafts([])
    stop.current = new AbortController()
    try {
      const how = HOW[word.toLowerCase()] ?? `the "${word}" version`
      const ask = [`A variation of "${base}": ${how}. Keep the same idea, size, weight and style; change only what this variation needs.`, lookHint(ed.library.style, size)].filter(Boolean).join(' ')
      const m = await askMake({ name, size, strokeWidth, ask, current: shapes.length ? shapes : undefined, siblings: pickSiblings(ed.library, size, icon.id, icon.tags), sketch: true, count: 3, paint: paintOf(icon, size, ed.library.style) }, stop.current.signal)
      setDrafts(m.versions)
      setPick(0)
      if (!m.versions.length) setError('No drawings came back. Try again, or start from a copy.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof AgentError ? e.message : 'Something went wrong talking to the helper.')
    } finally {
      setBusy(false)
    }
  }

  const make = (drawn: boolean) => {
    const d = drawn ? drafts[pick] : undefined
    ed.makeVariation(icon.id, name, d ? { size, shapes: d.shapes } : undefined)
    say(`${name} made, grouped under ${base}. ⌘Z undoes it.`)
    dialog.current?.close()
  }

  return (
    <dialog ref={dialog} className="export-dialog var-dialog" aria-labelledby="var-title" onClose={onClose}>
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="var-title">Make a variation of {base}</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        <p className="gen-lead">Variations stay grouped under {base}, and the repeat check leaves them alone.</p>
        <div className="chips" role="radiogroup" aria-label="Kind of variation">
          {VARIATIONS.map((v) => (
            <button
              key={v}
              role="radio"
              aria-checked={!own.trim() && kind === v}
              className={!own.trim() && kind === v ? 'chip on' : 'chip'}
              onClick={() => {
                setKind(v)
                setOwn('')
                setDrafts([])
              }}
            >
              {v}
            </button>
          ))}
        </div>
        <label className="gen-field">
          <span>Or your own</span>
          <input
            value={own}
            placeholder="ringing, small, with badge"
            onChange={(e) => {
              setOwn(e.target.value)
              setDrafts([])
            }}
          />
        </label>
        <div className="var-name">
          <Thumb shapes={shapes} size={size} strokeWidth={strokeWidth} px={40} label={icon.name} />
          <span aria-hidden="true">→</span>
          <b>{name}</b>
        </div>
        {repeat && <p className="hint warn">{repeat.why}.</p>}

        {(busy || drafts.length > 0) && (
          <div className="ask-tabs three" role="radiogroup" aria-label="Drawings">
            {busy
              ? [0, 1, 2].map((n) => (
                  <span key={n} className="ask-tab drawing" aria-hidden="true">
                    <span className="ask-tab-art" />
                    <span className="ask-tab-label">Drawing…</span>
                  </span>
                ))
              : drafts.map((d, n) => (
                  <button
                    key={n}
                    role="radio"
                    aria-checked={pick === n}
                    tabIndex={pick === n ? 0 : -1}
                    className={pick === n ? 'ask-tab on' : 'ask-tab'}
                    onClick={() => setPick(n)}
                    onKeyDown={(e) => {
                      const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? n + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? n - 1 : null
                      if (to === null) return
                      e.preventDefault()
                      const next = (to + drafts.length) % drafts.length
                      setPick(next)
                      ;(e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus()
                    }}
                    title={d.note}
                  >
                    <span className="ask-tab-art">
                      <Thumb shapes={d.shapes} size={size} strokeWidth={strokeWidth} px={40} label={`Option ${n + 1}`} />
                    </span>
                    <span className="ask-tab-label">{n + 1}</span>
                  </button>
                ))}
          </div>
        )}
        {error && <p className="ex-note error">{error}</p>}

        <footer className="ex-foot">
          <button disabled={busy || !!repeat} onClick={() => make(false)} title="A copy of every size, to change by hand">
            Start from a copy
          </button>
          <span className="ex-gap" />
          {busy ? (
            <button onClick={() => stop.current?.abort()}>Stop</button>
          ) : (
            <button onClick={draw} disabled={!!repeat}>
              {drafts.length ? 'Draw again' : 'Draw with Claude'}
            </button>
          )}
          {drafts.length > 0 && !busy && (
            <button className="primary" disabled={!!repeat} onClick={() => make(true)}>
              Add {name}
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}
