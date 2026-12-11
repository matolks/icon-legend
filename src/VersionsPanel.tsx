import { useEffect, useRef, useState } from 'react'
import { AgentError, askMake, usageText, type Made } from './agentClient'
import { pickSiblings } from './core/siblings'
import type { Shape } from './core/model'
import { Panel } from './Panel'
import type { Editor } from './store'
import { Thumb } from './Thumb'

/**
 * Three fresh drawings of this icon from Claude, in the style of a few others in the library.
 * Pick one to replace this size's drawing (one undo step) or to keep as a new icon.
 */
export function VersionsPanel({ ed, say }: { ed: Editor; say: (m: string) => void }) {
  const [ask, setAsk] = useState('')
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<Made | null>(null)
  const [pick, setPick] = useState(0)
  const [error, setError] = useState('')
  const abort = useRef<AbortController | null>(null)
  const base = useRef<{ iconId: string; size: number; shapes: Shape[] } | null>(null)
  const { icon, size, shapes, variant } = ed

  useEffect(() => {
    abort.current?.abort()
    setMade(null)
    setBusy(false)
  }, [icon.id, size])

  const run = async () => {
    setBusy(true)
    setError('')
    setMade(null)
    base.current = { iconId: icon.id, size, shapes }
    abort.current = new AbortController()
    try {
      const siblings = pickSiblings(ed.library, size, icon.id, icon.tags)
      const m = await askMake({ name: icon.name || 'Untitled', size, strokeWidth: variant.strokeWidth, ask: ask.trim() || undefined, current: shapes, siblings }, abort.current.signal)
      setMade(m)
      setPick(0)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof AgentError ? e.message : 'Something went wrong talking to the helper.')
    } finally {
      setBusy(false)
    }
  }

  const chosen = made?.versions[pick]
  const stale = () => !base.current || base.current.iconId !== icon.id || base.current.size !== size || base.current.shapes !== shapes

  const replace = () => {
    if (!chosen) return
    if (stale()) return setError('The drawing changed while Claude was working. Ask again for versions of the new one.')
    ed.editShapes(() => chosen.shapes)
    say(`Replaced the ${size} drawing. ⌘Z brings the old one back.`)
    setMade(null)
  }
  const keepNew = () => {
    if (!chosen) return
    ed.addIconWith(`${icon.name || 'Untitled'} ${pick + 1}`, size, chosen.shapes, icon.tags)
    say('Kept as a new icon, opened here.')
    setMade(null)
  }

  return (
    <Panel id="versions" title="New versions" meta={`${icon.name || 'Untitled'} at ${size}`}>
      <div className="ask">
        <input className="ask-input" value={ask} placeholder="Anything to aim for? (optional)" onChange={(e) => setAsk(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && !busy && run()} disabled={busy} />
        <div className="row end">
          {busy ? (
            <>
              <span className="hint">Drawing three versions…</span>
              <button onClick={() => abort.current?.abort()}>Stop</button>
            </>
          ) : (
            <button onClick={run} title="Claude draws this icon three ways from scratch, matching a few others in the library">
              Draw 3 versions
            </button>
          )}
        </div>
        {error && <p className="hint warn">{error}</p>}
        {made && (
          <div className="ask-draft">
            <div className="versions" role="radiogroup" aria-label="Versions">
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
              <button onClick={() => setMade(null)}>Discard</button>
              <button onClick={keepNew}>Keep as new icon</button>
              <button className="primary" onClick={replace}>Replace</button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}
