import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { addUsage, AgentError, askEdit, askMake, askParts, askRefine, health, NO_USAGE, usageText, type Draft, type Usage } from './agentClient'
import type { Selection } from './Canvas'
import { lookHint, lookOfIcon, notesHint } from './core/look'
import type { Shape } from './core/model'
import { detectPaint, paintOf, paintRules, REFINE_LEVELS, type IconPaint, type RefineLevel } from './core/paint'
import { pickSiblings } from './core/siblings'
import { readPicks, recordPick, styleBarFor } from './core/taste'
import { Panel } from './Panel'
import { StylePanel } from './StylePanel'
import { StyleTips } from './StyleFit'
import type { Editor } from './store'
import { Thumb } from './Thumb'

type Mode = 'refine' | 'new' | 'fit'
/** One option tile. Kept ones stay when you ask again; the rest are drawn again in place. */
export type Slot = { draft: Draft | null; kept: boolean; state: 'ready' | 'drawing' | 'failed' }
type Options = { mode: Mode; slots: Slot[]; usage: Usage; held?: Draft[]; bar?: number }

/** Asking again: kept options stay where they are, the rest become placeholders to redraw. */
export function planRedraw(before: Slot[], count = COUNT): { slots: Slot[]; redo: number[] } {
  const slots: Slot[] = Array.from({ length: count }, (_, n) => (before[n]?.kept && before[n].draft ? before[n] : { draft: null, kept: false, state: 'drawing' }))
  return { slots, redo: slots.map((x, n) => (x.state === 'drawing' ? n : -1)).filter((n) => n >= 0) }
}

/** Put what came back into the placeholders, in order; any left over didn't come back. */
export function fillSlots(slots: Slot[], redo: number[], versions: Draft[]): Slot[] {
  return slots.map((x, n) => {
    const at = redo.indexOf(n)
    if (at < 0) return x
    const v = versions[at]
    return v ? { draft: v, kept: false, state: 'ready' } : { draft: null, kept: false, state: 'failed' }
  })
}

const COUNT = 3
const storage = () => (typeof localStorage === 'undefined' ? null : localStorage)

/** Held-back versions into the tiles that came back empty, so they can be looked at anyway. */
export function showHeld(slots: Slot[], held: Draft[]): Slot[] {
  let n = 0
  return slots.map((x) => (x.state === 'failed' && n < held.length ? { draft: held[n++], kept: false, state: 'ready' } : x))
}
const WORKING: Record<Mode, string> = { refine: 'Refining…', new: 'Drawing new versions…', fit: 'Redrawing to fit…' }

/**
 * Claude on one icon: Refine what's drawn (or the selected shapes), Generate new versions from
 * the name, or Style tips on how it fits the library. Every ask comes back as three options
 * to tab through beside the current drawing, which always stays as the first tile. Keep the
 * options you like and ask again: only the others are redrawn, in place. Nothing changes, and
 * nothing is saved anywhere, until you pick one and press Use this or Keep as new icon.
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
  // How far a whole-icon Refine may go, from tidying to redrawing.
  const [level, setLevel] = useState<RefineLevel>('clean')
  // Parts to refine one at a time, the rest held still. Empty: the whole icon.
  const [parts, setParts] = useState<string[]>([])
  const [naming, setNaming] = useState(false)
  const base = useRef<{ shapes: Shape[]; iconId: string; size: number } | null>(null)
  const abort = useRef<AbortController | null>(null)
  const strip = useRef<HTMLDivElement>(null)
  const lastHint = useRef('')

  const { size, shapes, icon, variant } = ed
  const named = !!icon.name?.trim() && icon.name.trim().toLowerCase() !== 'untitled'
  const selected = sel.shapes.length
  const paint: IconPaint = paintOf(icon, size, ed.library.style)
  const seen = detectPaint(shapes)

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
    setParts([])
  }, [icon.id, size])

  const shown = shapes.filter((s) => !s.hidden)
  const picked = parts.filter((id) => shown.some((s) => s.id === id))
  const togglePart = (id: string) => setParts(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id])
  const nameParts = async () => {
    if (naming) return
    setNaming(true)
    setError('')
    try {
      const { labels } = await askParts({ name: icon.name || 'Untitled', shapes: shown, size, strokeWidth: variant.strokeWidth })
      ed.editShapes((all) => all.map((s) => (labels[s.id] ? { ...s, label: labels[s.id] } : s)))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setNaming(false)
    }
  }

  const run = async (mode: Mode, hint = '') => {
    if (busy) return
    // Asking again keeps the options you kept, where they are, and redraws the rest.
    const { slots, redo } = planRedraw(options?.slots ?? [])
    if (!redo.length) return say('All three are pinned. Unpin one to draw it again.')
    const was = pick !== null && !redo.includes(pick) ? pick : null
    setBusy(mode)
    lastHint.current = hint
    setError('')
    setOffer(false)
    setOptions({ mode, slots, usage: options?.usage ?? NO_USAGE })
    setPick(was)
    base.current = { shapes, iconId: icon.id, size }
    abort.current = new AbortController()
    const signal = abort.current.signal
    const said = [hint, direction.trim()].filter(Boolean).join(' ')
    const count = redo.length
    // The library's style bar: new versions have to beat it, and the drawing, to be shown.
    const style = styleBarFor(ed.library, size, { target: shapes, strokeWidth: variant.strokeWidth, not: icon.id, picks: readPicks(storage(), ed.library) })
    let held: Draft[] = []
    let bar: number | undefined
    try {
      let versions: Draft[] = []
      let usage = NO_USAGE
      if (mode === 'refine' && selected) {
        // A change to the selected shapes: separate tries at the same ask.
        const notes = notesHint(ed.library.style)
        const prompt = `${said || 'Refine the selected shapes: cleaner geometry, reads better at real size, same idea.'}${notes ? `\n\n(${notes})` : ''}`
        const tries = await Promise.allSettled(Array.from({ length: count }, () => askEdit({ shapes, size, strokeWidth: variant.strokeWidth, selection: sel.shapes, prompt, paint }, signal)))
        for (const t of tries) {
          if (t.status === 'fulfilled') {
            versions.push(t.value)
            usage = addUsage(usage, t.value.usage)
          }
        }
        if (!versions.length) throw tries.find((t) => t.status === 'rejected')!.reason
      } else if (mode === 'refine') {
        // The whole icon: edited in place and held to its silhouette, unless it may be redrawn.
        const siblings = pickSiblings(ed.library, size, icon.id, icon.tags)
        const ask = [said, lookHint({ ...ed.library.style, paint: undefined }, size)].filter(Boolean).join(' ')
        const byPart = level !== 'redraw' && picked.length ? picked : undefined
        const m = await askRefine({ name: icon.name || 'Untitled', shapes, size, strokeWidth: variant.strokeWidth, level, paint, ask: ask || undefined, siblings, count, parts: byPart, style }, signal)
        versions = m.versions
        held = m.held ?? []
        bar = m.bar
        usage = m.usage
        if (m.strayed) say(m.strayed === 1 ? 'One version lost the icon’s shape, so it was left out.' : `${m.strayed} versions lost the icon’s shape, so they were left out.`)
        if (!versions.length && !held.length) throw new AgentError('Every version drifted too far from your drawing. Try again, or pick Redraw to let it change the shape.')
      } else {
        const siblings = pickSiblings(ed.library, size, icon.id, icon.tags)
        // This icon's own paint wins over the library's, so a filled icon in an outline library stays filled.
        const ask = [said, lookHint({ ...ed.library.style, paint: undefined }, size)].filter(Boolean).join(' ')
        const m = await askMake(
          { name: icon.name || 'Untitled', size, strokeWidth: variant.strokeWidth, ask: ask || undefined, current: shapes.length ? shapes : undefined, siblings, sketch: mode !== 'new', count, paint, style },
          signal,
        )
        versions = m.versions
        held = m.held ?? []
        bar = m.bar
        usage = m.usage
      }
      const next = fillSlots(slots, redo, versions)
      setOptions({ mode, slots: next, usage: addUsage(options?.usage ?? NO_USAGE, usage), ...(held.length ? { held, bar } : {}) })
      const first = redo.find((n) => next[n].draft) ?? null
      const to = was ?? first
      setPick(to)
      setSetup(null)
      requestAnimationFrame(() => strip.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus())
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof AgentError ? e.message : 'Something went wrong talking to the helper.')
      // Nothing came back: the kept ones stay, the rest go.
      const left = slots.map((x): Slot => (x.state === 'drawing' ? { draft: null, kept: false, state: 'failed' } : x))
      setOptions(left.some((x) => x.draft) ? { mode, slots: left, usage: options?.usage ?? NO_USAGE } : null)
    } finally {
      setBusy(null)
    }
  }

  const slots = options?.slots ?? []
  const chosen = pick === null ? undefined : (slots[pick]?.draft ?? undefined)
  const stale = () => !base.current || base.current.iconId !== icon.id || base.current.size !== size || base.current.shapes !== shapes

  /** Teach the style score what they keep: the chosen version against the others, or all turned down. */
  const learn = (kept: Draft | null, passed: Draft[]) => recordPick(storage(), ed.library, kept?.shapes ?? null, passed.map((d) => d.shapes), size, variant.strokeWidth)
  const others = () => slots.map((x) => x.draft).filter((d): d is Draft => !!d && d !== chosen)
  const tryAgain = () => {
    if (!options) return
    learn(null, slots.filter((x) => x.draft && !x.kept).map((x) => x.draft!))
    run(options.mode, lastHint.current)
  }

  const useIt = () => {
    if (!chosen || !options) return
    if (stale()) return setError('The drawing changed while Claude was working. Ask again for options on the new one.')
    learn(chosen, others())
    ed.editShapes(() => chosen.shapes)
    const ids = new Set(chosen.shapes.map((s) => s.id))
    setSel({ shapes: sel.shapes.filter((id) => ids.has(id)), nodes: [] })
    say(`Kept option ${(pick ?? 0) + 1}. ⌘Z brings the old drawing back.`)
    setOffer(options.mode !== 'new')
    setOptions(null)
  }
  const keepNew = () => {
    if (!chosen) return
    learn(chosen, others())
    // Another take on the same icon: kept as a variation, grouped under it.
    ed.makeVariation(icon.id, `${icon.name || 'Untitled'} ${(pick ?? 0) + 1}`, { size, shapes: chosen.shapes })
    say('Kept as a variation, grouped under this icon and opened here. The original is unchanged.')
    setOptions(null)
  }
  const toggleKeep = (n: number) => options && setOptions({ ...options, slots: slots.map((x, i) => (i === n ? { ...x, kept: !x.kept } : x)) })

  // Arrows, Home and End step through Current and the ready options, like tabs. Tab leaves.
  const order: (number | null)[] = [null, ...slots.map((x, n) => (x.draft ? n : -1)).filter((n) => n >= 0)]
  const onStripKey = (e: KeyboardEvent) => {
    if (!options) return
    const at = Math.max(0, order.indexOf(pick))
    const step: Record<string, number> = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: order.length - 1 }
    if (!(e.key in step)) return
    e.preventDefault()
    const next = order[(step[e.key] + order.length) % order.length]
    setPick(next)
    strip.current?.querySelector<HTMLButtonElement>(`[data-slot="${next ?? 'current'}"]`)?.focus()
  }

  const redoCount = planRedraw(slots).redo.length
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
          <>
          <div className="ask-paint" role="radiogroup" aria-label="Drawn as">
            <span className="hint">Drawn as</span>
            {(['outline', 'filled'] as const).map((p) => (
              <button key={p} role="radio" aria-checked={paint === p} className={paint === p ? 'chip on' : 'chip'} onClick={() => ed.setIconPaint(p === seen && !icon.paint ? undefined : p)} title={paintRules(p, size)}>
                {p === 'outline' ? 'Outline' : 'Filled'}
              </button>
            ))}
            {icon.paint ? (
              <button className="link" onClick={() => ed.setIconPaint(undefined)} title="Go back to reading it from the drawing">
                Auto
              </button>
            ) : (
              <span className="hint" title="Read from the drawing. Pick one to set it for this icon.">
                auto
              </span>
            )}
          </div>
          {!selected && shapes.length > 0 && (
            <div className="ask-level" role="radiogroup" aria-label="How far Refine goes">
              {REFINE_LEVELS.map((l) => (
                <button key={l.id} role="radio" aria-checked={level === l.id} className={level === l.id ? 'chip on' : 'chip'} onClick={() => setLevel(l.id)} title={l.hint}>
                  {l.label}
                </button>
              ))}
            </div>
          )}
          {!selected && shown.length > 1 && level !== 'redraw' && !options && (
            <div className="ask-parts" role="group" aria-label="Parts to refine">
              <span className="hint" title="Refine picked parts one at a time while the rest stay as they are">
                Parts
              </span>
              <button className={picked.length ? 'chip' : 'chip on'} aria-pressed={!picked.length} onClick={() => setParts([])} title="Refine the whole icon at once">
                All
              </button>
              {shown.map((s, n) => (
                <button key={s.id} className={picked.includes(s.id) ? 'chip on' : 'chip'} aria-pressed={picked.includes(s.id)} onClick={() => togglePart(s.id)} title={picked.includes(s.id) ? 'Picked: refined on its own, in the order picked' : 'Refine this part on its own; the others stay put'}>
                  {s.label ?? `Part ${n + 1}`}
                </button>
              ))}
              {shown.some((s) => !s.label) && (
                <button className="link" disabled={naming} onClick={nameParts} title="Claude names each part by what it draws, like “top bun” or “lettuce”">
                  {naming ? 'Naming…' : 'Name parts'}
                </button>
              )}
            </div>
          )}
          {!options && <div className="ask-modes">
            <button
              disabled={!shapes.length}
              onClick={() => run('refine')}
              title={selected ? `Claude changes the ${selected === 1 ? 'selected shape' : `${selected} selected shapes`} three ways` : shapes.length ? `${REFINE_LEVELS.find((l) => l.id === level)!.hint}${picked.length && level !== 'redraw' ? `, ${picked.length === 1 ? 'one part' : `${picked.length} parts one at a time`}` : ''}, three ways` : 'Draw or sketch something first'}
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
          </div>}
          </>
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
            <div className="ask-tabs" role="radiogroup" aria-label="Options" ref={strip} onKeyDown={onStripKey}>
              <button role="radio" data-slot="current" aria-checked={pick === null} tabIndex={pick === null ? 0 : -1} className={pick === null ? 'ask-tab on' : 'ask-tab'} onClick={() => setPick(null)} title="Leave the drawing as it is">
                <span className="ask-tab-art">
                  <Thumb shapes={base.current?.shapes ?? shapes} size={size} strokeWidth={variant.strokeWidth} px={40} label="Current drawing" />
                </span>
                <span className="ask-tab-label">{(base.current?.shapes ?? shapes).length ? 'Current' : 'Empty'}</span>
              </button>
              {slots.map((x, n) => {
                const v = x.draft
                const bad = v ? v.errors.length + v.findings.filter((f) => f.level === 'error').length : 0
                if (!v)
                  return (
                    <span key={n} className={`ask-tab ${x.state}`} aria-hidden="true">
                      <span className="ask-tab-art" />
                      <span className="ask-tab-label">{x.state === 'drawing' ? 'Drawing…' : 'No luck'}</span>
                    </span>
                  )
                return (
                  <button
                    key={n}
                    role="radio"
                    data-slot={n}
                    aria-checked={pick === n}
                    tabIndex={pick === n ? 0 : -1}
                    className={`ask-tab${pick === n ? ' on' : ''}${x.kept ? ' kept' : ''}`}
                    onClick={() => setPick(n)}
                    title={[v.score !== undefined ? `Style score ${v.score}` : '', v.why ? `Held back: ${v.why}` : '', v.note].filter(Boolean).join('. ')}
                  >
                    <span className="ask-tab-art">
                      <Thumb shapes={v.shapes} size={size} strokeWidth={variant.strokeWidth} px={40} label={`Option ${n + 1}${x.kept ? ', kept' : ''}`} />
                    </span>
                    <span className="ask-tab-label">
                      {n + 1}
                      {bad ? ' · check' : ''}
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="ask-keeps" role="group" aria-label="Keep when asking again">
              <span className="ask-keep fixed" title="Your drawing always stays">
                Stays
              </span>
              {slots.map((x, n) =>
                x.draft ? (
                  <button key={n} className={x.kept ? 'ask-keep on' : 'ask-keep'} aria-pressed={x.kept} disabled={!!busy} onClick={() => toggleKeep(n)} title={x.kept ? 'Pinned. Try again leaves it where it is.' : 'Pin it so Try again leaves it'}>
                    {x.kept ? '✓ Pinned' : 'Pin'}
                  </button>
                ) : (
                  <span key={n} className="ask-keep fixed" />
                ),
              )}
            </div>
            <p className="hint ask-help">
              <b>Keep this one</b> puts the option you picked in your drawing (⌘Z undoes it). <b>Try again</b> draws new options in place of the ones you haven’t pinned. <b>Close without saving</b> leaves your drawing as it was. ← → steps through them.
            </p>
            {options.held?.length ? (
              <p className="hint ask-held">
                {options.held.length === 1 ? 'One version was held back' : `${options.held.length} versions were held back`} for not beating {base.current?.shapes.length ? 'your drawing or ' : ''}the library{options.bar ? ` (its bar is a style score of ${options.bar})` : ''}: {[...new Set(options.held.map((d) => d.why).filter(Boolean))].join('; ')}.{' '}
                <button className="link" onClick={() => setOptions({ ...options, slots: showHeld(slots, options.held!), held: undefined })}>
                  Show them anyway
                </button>
              </p>
            ) : null}
            {chosen?.why && <p className="hint warn">Held back: {chosen.why}</p>}
            {chosen?.note && <p className="ask-note">{chosen.note}</p>}
            {problems.map((p) => (
              <p key={p} className="hint warn">{p}</p>
            ))}
            <div className="row end">
              <span className="hint ask-usage" title="Tokens used for this ask">{usageText(options.usage)}</span>
              <button disabled={!!busy} onClick={() => setOptions(null)} title="Close the options and leave your drawing as it was">
                Close without saving
              </button>
              {!busy && redoCount > 0 && (
                <button onClick={tryAgain} title="New options in place of the ones you haven’t pinned">
                  Try again{redoCount < slots.length ? ` (${redoCount})` : ''}
                </button>
              )}
              <button disabled={!chosen} onClick={keepNew} title="Add it as a variation of this icon and leave this one as it is">
                Save as new icon
              </button>
              <button className="primary" disabled={!chosen || !!busy} title={chosen ? `Replace the ${size} px drawing with option ${(pick ?? 0) + 1} (⌘Z undoes it)` : 'Click an option above first'} onClick={useIt}>
                {chosen ? 'Keep this one' : 'Pick an option'}
              </button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}
