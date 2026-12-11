import { useEffect, useRef, useState } from 'react'
import { AgentError, askMake, usageText, type Made } from './agentClient'
import { lookHint, lookOfIcon } from './core/look'
import { pickSiblings } from './core/siblings'
import type { Shape } from './core/model'
import { Panel } from './Panel'
import { StylePanel } from './StylePanel'
import type { Editor } from './store'
import { Thumb } from './Thumb'

/**
 * New drawings of this icon from Claude, in the style of a few others in the library: three
 * fresh takes, or cleaned-up versions of a rough sketch drawn here. "Keep current" stays picked
 * until you choose a version; only then can it replace this size's drawing (one undo step) or
 * become a new icon.
 */
export function VersionsPanel({ ed, say }: { ed: Editor; say: (m: string) => void }) {
  const [ask, setAsk] = useState('')
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<Made | null>(null)
  const [pick, setPick] = useState<number | null>(null)
  const [mode, setMode] = useState<'redraw' | 'refine' | 'one'>('redraw')
  const [error, setError] = useState('')
  // After a refined sketch is kept, offer to take its look for the whole library.
  const [offer, setOffer] = useState(false)
  const [styling, setStyling] = useState(false)
  const abort = useRef<AbortController | null>(null)
  const base = useRef<{ iconId: string; size: number; shapes: Shape[] } | null>(null)
  const { icon, size, shapes, variant } = ed
  const named = !!icon.name?.trim() && icon.name.trim().toLowerCase() !== 'untitled'

  useEffect(() => {
    abort.current?.abort()
    setMade(null)
    setBusy(false)
  }, [icon.id, size])

  const run = async (how: 'redraw' | 'refine' | 'one' = 'redraw') => {
    setMode(how)
    setBusy(true)
    setError('')
    setMade(null)
    setOffer(false)
    base.current = { iconId: icon.id, size, shapes }
    abort.current = new AbortController()
    try {
      const siblings = pickSiblings(ed.library, size, icon.id, icon.tags)
      const hint = [ask.trim(), lookHint(ed.library.style, size)].filter(Boolean).join(' ')
      const m = await askMake({ name: icon.name || 'Untitled', size, strokeWidth: variant.strokeWidth, ask: hint || undefined, current: how === 'one' ? undefined : shapes, siblings, sketch: how === 'refine', count: how === 'one' ? 1 : undefined }, abort.current.signal)
      setMade(m)
      // One drawing of an empty icon is picked straight away; anything else waits for you.
      setPick(how === 'one' && !shapes.length && m.versions.length ? 0 : null)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof AgentError ? e.message : 'Something went wrong talking to the helper.')
    } finally {
      setBusy(false)
    }
  }

  const chosen = pick === null ? undefined : made?.versions[pick]
  const stale = () => !base.current || base.current.iconId !== icon.id || base.current.size !== size || base.current.shapes !== shapes

  const replace = () => {
    if (!chosen) return
    if (stale()) return setError('The drawing changed while Claude was working. Ask again for versions of the new one.')
    ed.editShapes(() => chosen.shapes)
    say(`Replaced the ${size} drawing. ⌘Z brings the old one back.`)
    setMade(null)
    setOffer(mode === 'refine')
  }
  const keepNew = () => {
    if (!chosen) return
    ed.addIconWith(`${icon.name || 'Untitled'} ${(pick ?? 0) + 1}`, size, chosen.shapes, icon.tags)
    say('Kept as a new icon, opened here.')
    setMade(null)
    setOffer(mode === 'refine')
  }

  return (
    <Panel id="versions" title="New versions" meta={`${icon.name || 'Untitled'} at ${size}`}>
      <div className="ask">
        <input className="ask-input" value={ask} placeholder="Anything to aim for? (optional)" onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && run()} disabled={busy} />
        <div className="row end">
          {busy ? (
            <>
              <span className="hint">{mode === 'refine' ? 'Cleaning up your sketch…' : mode === 'one' ? `Drawing “${icon.name || 'Untitled'}”…` : 'Drawing three versions…'}</span>
              <button onClick={() => abort.current?.abort()}>Stop</button>
            </>
          ) : (
            <>
              <button disabled={!shapes.length} onClick={() => run('refine')} title={shapes.length ? 'Sketch the idea roughly with any tool, then Claude cleans it up three ways in the library’s style' : 'Sketch the idea roughly first, with the pen or any shapes'}>
                Refine my sketch
              </button>
              <button onClick={() => run('redraw')} title="Claude draws this icon three ways from scratch, matching a few others in the library">
                Draw 3 versions
              </button>
              <button
                className={shapes.length ? undefined : 'primary'}
                disabled={!named}
                onClick={() => run('one')}
                title={named ? `Claude draws one “${icon.name}” from its name, in the library’s style` : 'Name the icon first, at the top'}
              >
                Draw from name
              </button>
            </>
          )}
        </div>
        {error && <p className="hint warn">{error}</p>}
        {offer && !made && !busy && (
          <p className="hint style-offer">
            Like how it came out?{' '}
            <button className="link" onClick={() => setStyling(true)}>
              Use its look for the library…
            </button>
          </p>
        )}
        {styling && <StylePanel ed={ed} start={{ ...lookOfIcon(icon, ed.library.style), from: icon.name || 'Untitled' }} onClose={() => { setStyling(false); setOffer(false) }} />}
        {made && (
          <div className="ask-draft">
            <div className="versions" role="radiogroup" aria-label="Versions">
              <button role="radio" aria-checked={pick === null} className={pick === null ? 'version on' : 'version'} onClick={() => setPick(null)} title="Leave the drawing as it is">
                <Thumb shapes={base.current?.shapes ?? shapes} size={size} strokeWidth={variant.strokeWidth} label="Current drawing" />
                <span>{mode === 'refine' ? 'My sketch' : shapes.length ? 'Current' : 'Empty'}</span>
              </button>
              {made.versions.map((v, n) => {
                const bad = v.errors.length + v.findings.filter((f) => f.level === 'error').length
                return (
                  <button key={n} role="radio" aria-checked={pick === n} className={pick === n ? 'version on' : 'version'} onClick={() => setPick(n)} title={v.note}>
                    <Thumb shapes={v.shapes} size={size} strokeWidth={variant.strokeWidth} label={`Version ${n + 1}`} />
                    <span>{bad ? `${n + 1} · has problems` : n + 1}</span>
                  </button>
                )
              })}
            </div>
            {chosen?.note && <p className="ask-note">{chosen.note}</p>}
            {chosen && [...chosen.errors, ...chosen.findings.map((f) => f.message)].map((p) => <p key={p} className="hint">{p}</p>)}
            {made.failed.length > 0 && <p className="hint">{made.failed.length} version{made.failed.length > 1 ? 's' : ''} didn’t come back.</p>}
            <div className="row end">
              <span className="hint ask-usage">{usageText(made.usage)}</span>
              <button onClick={() => setMade(null)}>{pick === null ? 'Keep current' : 'Discard'}</button>
              <button disabled={!chosen} onClick={keepNew}>Keep as new icon</button>
              <button className="primary" disabled={!chosen} title={chosen ? undefined : 'Pick a version first'} onClick={replace}>
                Replace
              </button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}
