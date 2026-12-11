import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { AgentError, askEdit, askMake, health, usageText, type Draft, type Usage } from './agentClient'
import type { Selection } from './Canvas'
import { lookHint, lookOfIcon, notesHint } from './core/look'
import type { Shape } from './core/model'
import { pickSiblings } from './core/siblings'
import { Panel } from './Panel'
import { StylePanel } from './StylePanel'
import { StyleTips } from './StyleFit'
import type { Editor } from './store'
import { Thumb } from './Thumb'

type Mode = 'refine' | 'new' | 'fit'
type Options = { mode: Mode; versions: Draft[]; failed: number; usage: Usage }

const COUNT = 3
const NO_USAGE: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
const addUsage = (a: Usage, b: Usage): Usage => ({ input: a.input + b.input, output: a.output + b.output, cacheRead: a.cacheRead + b.cacheRead, cacheWrite: a.cacheWrite + b.cacheWrite })
const WORKING: Record<Mode, string> = { refine: 'Refining it three ways…', new: 'Drawing three new versions…', fit: 'Redrawing it three ways to fit…' }

/**
 * Claude on one icon: Refine what's drawn (or the selected shapes), Generate new versions from
 * the name, or Style tips on how it fits the library. Every ask comes back as three options
 * to tab through beside the current drawing. Nothing changes, and nothing is saved anywhere,
 * until you pick one and press Use this or Keep as new icon (one undo step).
 */
export function AskPanel({ ed, sel, setSel, say }: { ed: Editor; sel: Selection; setSel: (s: Selection) => void; say: (m: string) => void }) {
  const [direction, setDirection] = useState('')
  const [showDirection, setShowDirection] = useState(false)
  const [tips, setTips] = useState(false)
  const [busy, setBusy] = useState<Mode | null>(null)
  const [options, setOptions] = useState<Options | null>(null)
  const [pick, setPick] = useState<number | null>(null)
  const [error, setError] = useState('')
  const [setup, setSetup] = useState<string | null>(null)
  // After a refine is used, offer to take its look for the whole library.
  const [offer, setOffer] = useState(false)
  const [styling, setStyling] = useState(false)
  const base = useRef<{ shapes: Shape[]; iconId: string; size: number } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const strip = useRef<HTMLDivElement>(null)

  const { size, shapes, icon, variant } = ed
  const named = !!icon.name?.trim() && icon.name.trim().toLowerCase() !== 'untitled'
  const selected = sel.shapes.length

  // Say up front if the helper isn't set up, instead of after a press.
  useEffect(() => {
    health()
      .then((h) => setSetup(h.ready ? null : (h.why ?? 'The helper is running but not set up.')))
      .catch((e: Error) => setSetup(e.message))
  }, [])

  // Options belong to the drawing they were made from; switching icon or size drops them.
  useEffect(() => {
    abort.current?.abort()
    setOptions(null)
    setBusy(null)
    setOffer(false)
  }, [icon.id, size])

  const run = async (mode: Mode, hint = '') => {
    if (busy) return
    setBusy(mode)
    setError('')
    setOptions(null)
    setOffer(false)
    base.current = { shapes, iconId: icon.id, size }
    abort.current = new AbortController()
    const signal = abort.current.signal
    const said = [hint, direction.trim()].filter(Boolean).join(' ')
    try {
      let versions: Draft[] = []
      let failed = 0
      let usage = NO_USAGE
      if (mode === 'refine' && selected) {
        // A change to the selected shapes: three separate tries at the same ask.
        const notes = notesHint(ed.library.style)
        const prompt = `${said || 'Refine the selected shapes: cleaner geometry, reads better at real size, same idea.'}${notes ? `\n\n(${notes})` : ''}`
        const tries = await Promise.allSettled(Array.from({ length: COUNT }, () => askEdit({ shapes, size, strokeWidth: variant.strokeWidth, selection: sel.shapes, prompt }, signal)))
        for (const t of tries) {
          if (t.status === 'fulfilled') {
            versions.push(t.value)
            usage = addUsage(usage, t.value.usage)
          } else failed++
        }
        if (!versions.length) throw tries.find((t) => t.status === 'rejected')!.reason
      } else {
        const siblings = pickSiblings(ed.library, size, icon.id, icon.tags)
        const ask = [said, lookHint(ed.library.style, size)].filter(Boolean).join(' ')
        const m = await askMake(
          { name: icon.name || 'Untitled', size, strokeWidth: variant.strokeWidth, ask: ask || undefined, current: shapes.length ? shapes : undefined, siblings, sketch: mode !== 'new', count: COUNT },
          signal,
        )
        versions = m.versions
        failed = m.failed.length
        usage = m.usage
      }
      setOptions({ mode, versions, failed, usage })
      setPick(versions.length ? 0 : null)
      setSetup(null)
      requestAnimationFrame(() => strip.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus())
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof AgentError ? e.message : 'Something went wrong talking to the helper.')
    } finally {
      setBusy(null)
    }
  }

  const chosen = pick === null ? undefined : options?.versions[pick]
  const stale = () => !base.current || base.current.iconId !== icon.id || base.current.size !== size || base.current.shapes !== shapes

  const useIt = () => {
    if (!chosen || !options) return
    if (stale()) return setError('The drawing changed while Claude was working. Ask again for options on the new one.')
    ed.editShapes(() => chosen.shapes)
    const ids = new Set(chosen.shapes.map((s) => s.id))
    setSel({ shapes: sel.shapes.filter((id) => ids.has(id)), nodes: [] })
    say(`Used option ${(pick ?? 0) + 1}. ⌘Z brings the old drawing back.`)
    setOffer(options.mode !== 'new')
    setOptions(null)
  }
  const keepNew = () => {
    if (!chosen) return
    ed.addIconWith(`${icon.name || 'Untitled'} ${(pick ?? 0) + 1}`, size, chosen.shapes, icon.tags)
    say('Kept as a new icon, opened here. The original is unchanged.')
    setOptions(null)
  }

  // Left and right arrows step through Current and the options, like tabs.
  const onStripKey = (e: KeyboardEvent) => {
    if (!options || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return
    e.preventDefault()
    const order = [null, ...options.versions.map((_, n) => n)]
    const at = order.indexOf(pick)
    const next = order[(at + (e.key === 'ArrowRight' ? 1 : order.length - 1)) % order.length]
    setPick(next)
    strip.current?.querySelectorAll<HTMLButtonElement>('button')[order.indexOf(next)]?.focus()
  }

  const previewShapes = chosen ? chosen.shapes : (base.current?.shapes ?? shapes)
  const problems = chosen ? [...chosen.errors, ...chosen.findings.filter((f) => f.level === 'error').map((f) => f.message)] : []

  return (
    <Panel id="ask" title="Ask Claude" meta={selected ? 'Selection' : 'Whole icon'}>
      <div className="ask">
        {busy ? (
          <div className="row">
            <span className="hint">{WORKING[busy]}</span>
            <span className="ask-gap" />
            <button onClick={() => abort.current?.abort()}>Stop</button>
          </div>
        ) : (
          <div className="ask-modes">
            <button
              disabled={!shapes.length}
              onClick={() => run('refine')}
              title={selected ? `Claude changes the ${selected === 1 ? 'selected shape' : `${selected} selected shapes`} three ways` : shapes.length ? 'Keeps your idea and tidies it up three ways, in the library’s style' : 'Draw or sketch something first'}
            >
              Refine
            </button>
            <button
              disabled={!named && !shapes.length}
              onClick={() => run('new')}
              title={named ? `Three fresh drawings of “${icon.name}”, in the library’s style` : 'Name the icon first, at the top'}
            >
              Generate new
            </button>
            <button className={tips ? 'on' : undefined} aria-pressed={tips} onClick={() => setTips(!tips)} title="How this icon fits the library’s style">
              Style tips
            </button>
          </div>
        )}
        {showDirection ? (
          <input className="ask-input" value={direction} autoFocus placeholder="Direction, like “rounder” or “fewer parts” (optional)" onChange={(e) => setDirection(e.target.value)} disabled={!!busy} />
        ) : (
          <button className="link ask-more" onClick={() => setShowDirection(true)}>
            + Add a direction
          </button>
        )}
        {tips && !busy && <StyleTips ed={ed} say={say} busy={!!busy} onRedraw={(hint) => run('fit', hint)} />}
        {setup && !options && !busy && <p className="hint">{setup}</p>}
        {error && <p className="hint warn">{error}</p>}
        {offer && !options && !busy && (
          <p className="hint style-offer">
            Like how it came out?{' '}
            <button className="link" onClick={() => setStyling(true)}>
              Use its look for the library…
            </button>
          </p>
        )}
        {styling && <StylePanel ed={ed} start={{ ...lookOfIcon(icon, ed.library.style), from: icon.name || 'Untitled' }} onClose={() => { setStyling(false); setOffer(false) }} />}

        {options && (
          <div className="ask-draft">
            <div className="ask-preview">
              <Thumb shapes={previewShapes} size={size} strokeWidth={variant.strokeWidth} px={112} label={chosen ? `Option ${(pick ?? 0) + 1}` : 'Current drawing'} />
            </div>
            <div className="versions four" role="radiogroup" aria-label="Options" ref={strip} onKeyDown={onStripKey}>
              <button role="radio" aria-checked={pick === null} tabIndex={pick === null ? 0 : -1} className={pick === null ? 'version on' : 'version'} onClick={() => setPick(null)} title="Leave the drawing as it is">
                <Thumb shapes={base.current?.shapes ?? shapes} size={size} strokeWidth={variant.strokeWidth} px={40} label="Current drawing" />
                <span>{shapes.length ? 'Current' : 'Empty'}</span>
              </button>
              {options.versions.map((v, n) => {
                const bad = v.errors.length + v.findings.filter((f) => f.level === 'error').length
                return (
                  <button key={n} role="radio" aria-checked={pick === n} tabIndex={pick === n ? 0 : -1} className={pick === n ? 'version on' : 'version'} onClick={() => setPick(n)} title={v.note}>
                    <Thumb shapes={v.shapes} size={size} strokeWidth={variant.strokeWidth} px={40} label={`Option ${n + 1}`} />
                    <span>{bad ? `${n + 1} · check` : n + 1}</span>
                  </button>
                )
              })}
            </div>
            <p className="hint">← → to step through. Nothing changes until you press Use this.</p>
            {chosen?.note && <p className="ask-note">{chosen.note}</p>}
            {problems.map((p) => (
              <p key={p} className="hint warn">{p}</p>
            ))}
            {options.failed > 0 && <p className="hint">{options.failed} option{options.failed > 1 ? 's' : ''} didn’t come back.</p>}
            <div className="row end">
              <span className="hint ask-usage" title="Tokens used for this ask">{usageText(options.usage)}</span>
              <button onClick={() => setOptions(null)}>Discard</button>
              <button disabled={!chosen} onClick={keepNew} title="Add it as a separate icon and leave this one as it is">
                Keep as new icon
              </button>
              <button className="primary" disabled={!chosen} title={chosen ? `Replace the ${size} px drawing (⌘Z undoes it)` : 'Pick an option first'} onClick={useIt}>
                Use this
              </button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}
