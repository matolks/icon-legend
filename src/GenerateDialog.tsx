import { useEffect, useMemo, useRef, useState } from 'react'
import { paintOfSet } from './core/paint'
import { AgentError, askMake, usageText, type Draft, type StyleIcon, type Usage } from './agentClient'
import { draftFit, fitScore, redrawHint, typicalOf, type FitIssue } from './core/fit'
import { scaleShapes, shapesFor, styleSizes, styleStroke, type Library, type Shape } from './core/model'
import { isBlank } from './core/export'
import { svgToShapes } from './core/svgImport'
import { checkNames, lookAlike } from './core/repeats'
import { lookHint } from './core/look'
import { pickSiblings, referencesOf, referenceSiblings } from './core/siblings'
import { readPicks, styleBarFor } from './core/taste'
import { pool } from './generate'
import { useStarterPick } from './StarterPicker'
import type { Editor } from './store'
import { Thumb } from './Thumb'

type Item = {
  name: string
  state: 'waiting' | 'drawing' | 'ready' | 'failed'
  draft?: Draft
  error?: string
  keep: boolean
  /** What the style check still finds, and whether it took a second try. */
  issues?: FitIssue[]
  redrawn?: boolean
  /** The other sizes, each drawn on its own. */
  more?: Record<number, Shape[]>
  doing?: string
}

const SEEDS = 4
const AT_ONCE = 3
/** After the first few, the rest come this many at a time, so you can look before going on. */
const BATCH = 12
const ZERO: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

const MAX_GUIDES = 4

/** Icons that can guide a batch at this size: the ones picked first, then up to 24 others. */
function guidePool(lib: Library, size: number, chosen: string[]) {
  const ok = lib.icons
    .filter((i) => !isBlank(i))
    .map((i) => ({ id: i.id, name: i.name || 'Untitled', shapes: shapesFor(i, size) }))
    .filter((r) => r.shapes.length > 0 && r.shapes.length <= 30)
  const first = chosen.map((id) => ok.find((r) => r.id === id)).filter((r): r is (typeof ok)[number] => !!r)
  return [...first, ...ok.filter((r) => !chosen.includes(r.id)).slice(0, 24)]
}

const broken = (d: Draft) => d.errors.length > 0 || d.findings.some((f) => f.level === 'error')

type Step = 'names' | 'look' | 'seeds' | 'rest'
const STEPS: { id: Step; label: string }[] = [
  { id: 'names', label: 'Names' },
  { id: 'look', label: 'Look' },
  { id: 'seeds', label: 'First 4' },
  { id: 'rest', label: 'The rest' },
]

/**
 * Add icons to a library, one step at a time: pick names (from starter sets or your own),
 * choose the icons Claude matches, settle the look with the first four, then draw the rest
 * to match the ones you kept. Each drawing is checked against the library's style and drawn
 * once more when it's off. Nothing joins the library until you add them, as one undo step.
 */
export function GenerateDialog({ ed, initialNames, onClose }: { ed: Editor; initialNames?: string[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sizes = styleSizes(ed.library.style)
  const existing = useMemo(() => ed.library.icons.filter((i) => !isBlank(i)).map((i) => i.name), [ed.library.icons])
  const about = ed.library.style?.about?.trim()
  const notes = ed.library.style?.notes?.trim()
  const starters = useStarterPick(existing, [about, notes].filter(Boolean).join(' '), initialNames)
  const [size, setSize] = useState(sizes.includes(16) ? 16 : sizes[0])
  const [tag, setTag] = useState('')
  const [note, setNote] = useState('')
  const [check, setCheck] = useState(true)
  const [everySize, setEverySize] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [usage, setUsage] = useState<Usage>(ZERO)
  const stop = useRef<AbortController | null>(null)
  const [step, setStep] = useState<Step>(initialNames?.length ? 'look' : 'names')
  const [chosen, setChosen] = useState<string[]>(() => referencesOf(ed.library).map((i) => i.id))
  const [dropped, setDropped] = useState<{ name: string; text: string }[]>([])
  const [dragging, setDragging] = useState(false)
  const [dropNote, setDropNote] = useState('')

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    return () => stop.current?.abort()
  }, [])

  // Names the library already has, or a near one: skipped unless you say Make anyway.
  const picked = starters.names
  const drawnLib = useMemo(() => ({ ...ed.library, icons: ed.library.icons.filter((i) => !isBlank(i)) }), [ed.library])
  const repeats = useMemo(() => checkNames(picked, drawnLib), [picked, drawnLib])
  const [anyway, setAnyway] = useState<string[]>([])
  const names = picked.filter((n) => !repeats.has(n) || anyway.includes(n))
  const strokeWidth = styleStroke(ed.library.style, size)
  const others = sizes.filter((s) => s !== size)
  const refs = referenceSiblings(ed.library, size)
  // Icons Claude can match at this size: reference icons first, then the rest.
  const candidates = guidePool(ed.library, size, chosen)
  const full = chosen.length + dropped.length >= MAX_GUIDES
  const toggleRef = (id: string) => setChosen((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))
  const addSvgs = async (files: FileList | null) => {
    if (!files?.length) return
    setDropNote('')
    const read: { name: string; text: string }[] = []
    const bad: string[] = []
    for (const f of Array.from(files)) {
      const text = await f.text()
      const name = f.name.replace(/\.svg$/i, '')
      if (svgToShapes(text, 24).length) read.push({ name, text })
      else bad.push(f.name)
    }
    setDropped((now) => [...now, ...read.filter((r) => !now.some((x) => x.name === r.name))].slice(0, MAX_GUIDES))
    if (bad.length) setDropNote(`Couldn't read ${bad.join(', ')}. Use plain SVG icons with paths or shapes.`)
  }
  const started = items.length > 0
  const waiting = items.filter((i) => i.state === 'waiting').length
  const kept = items.filter((i) => i.keep && i.state === 'ready')

  const patch = (n: number, p: Partial<Item>) => setItems((now) => now.map((x, i) => (i === n ? { ...x, ...p } : x)))

  /** The style guide for a round: the library's reference icons, icons you kept here, then a few others. */
  const guides = (list: Item[]): StyleIcon[] => {
    const mine = list.filter((i) => i.keep && i.state === 'ready' && i.draft).map((i) => ({ name: i.name, shapes: i.draft!.shapes }))
    // The icons picked above always go; the ones kept here come next, then others from the library.
    const picked = guidePool(ed.library, size, chosen).filter((r) => chosen.includes(r.id))
    const outside = dropped.map((d) => ({ name: d.name, shapes: svgToShapes(d.text, size) })).filter((d) => d.shapes.length && d.shapes.length <= 30)
    const first = [...picked.map(({ name, shapes }) => ({ name, shapes })), ...outside]
    const lib = pickSiblings(ed.library, size).filter((s) => !first.some((f) => f.name === s.name))
    // Once some are kept, two of them lead: they're the look you settled on.
    return [...mine.slice(0, 2), ...first, ...mine.slice(2), ...lib].slice(0, Math.max(3, Math.min(first.length + Math.min(mine.length, 2), MAX_GUIDES)))
  }

  const addUsage = (m: { usage: Usage }) =>
    setUsage((u) => ({ input: u.input + m.usage.input, output: u.output + m.usage.output, cacheRead: u.cacheRead + m.usage.cacheRead, cacheWrite: u.cacheWrite + m.usage.cacheWrite }))

  const draw = async (list: Item[], which: number[]) => {
    setBusy(true)
    setError('')
    stop.current = new AbortController()
    const signal = stop.current.signal
    const siblings = guides(list)
    // Worked out once a round: it weighs the reference icons or the whole library.
    const typical = check ? typicalOf(ed.library) : undefined
    const hintAt = (s: number) => [note.trim(), tag.trim() && `These are all "${tag.trim()}" icons.`, lookHint(ed.library.style, s)].filter(Boolean).join(' ')
    const one = async (name: string, s: number, ask: string, guide: StyleIcon[]) => {
      // Filled or outline: the library's setting, else what most of the reference icons are.
      const paint = ed.library.style?.paint ?? paintOfSet(guide.map((g) => g.shapes))
      const style = styleBarFor(ed.library, s, { picks: readPicks(typeof localStorage === 'undefined' ? null : localStorage, ed.library) })
      const m = await askMake({ name, size: s, strokeWidth: styleStroke(ed.library.style, s), ask: ask || undefined, siblings: guide, count: 1, paint, style }, signal)
      addUsage(m)
      // A version held back by the style bar still comes back, with why, so one more try can beat it.
      const d = m.versions[0] ?? m.held?.[0]
      if (!d) throw new AgentError(m.failed[0] ?? 'Nothing came back.')
      return d
    }
    await pool(
      which,
      AT_ONCE,
      async (n) => {
        const name = list[n].name
        patch(n, { state: 'drawing', error: undefined, doing: undefined })
        try {
          let d = await one(name, size, hintAt(size), siblings)
          let issues = check ? draftFit(d.shapes, size, ed.library, typical) : []
          let redrawn = false
          // Off-style: one more try with what was off, and keep whichever fits better.
          if ((issues.length || d.why) && !broken(d) && !signal.aborted) {
            patch(n, { draft: d, doing: 'Off style, drawing again' })
            try {
              const again = await one(name, size, `${hintAt(size)} ${redrawHint(issues)}${d.why ? ` The last try was held back: ${d.why}.` : ''}`, siblings)
              const after = draftFit(again.shapes, size, ed.library, typical)
              if (!broken(again) && (fitScore(after) < fitScore(issues) || (d.why && !again.why && fitScore(after) <= fitScore(issues)))) {
                d = again
                issues = after
                redrawn = true
              }
            } catch (e) {
              if ((e as Error).name === 'AbortError') throw e
            }
          }
          // The other sizes, drawn from this one so they stay the same icon.
          const more: Record<number, Shape[]> = {}
          if (everySize && !broken(d)) {
            for (const s of others) {
              if (signal.aborted) break
              patch(n, { draft: d, doing: `Drawing ${s} px` })
              try {
                const guide = [{ name, shapes: scaleShapes(d.shapes, s / size) }, ...referenceSiblings(ed.library, s)].slice(0, 4)
                const m = await one(name, s, `${hintAt(s)} Draw the same icon as the first style icon, "${name}", at ${s} px: keep its idea and parts, and adjust the detail for this size.`, guide)
                if (!broken(m)) more[s] = m.shapes
              } catch (e) {
                if ((e as Error).name === 'AbortError') throw e
              }
            }
          }
          patch(n, { state: 'ready', draft: d, keep: !broken(d), issues, redrawn, more, doing: undefined })
        } catch (e) {
          const why = (e as Error).name === 'AbortError' ? 'Stopped.' : e instanceof AgentError ? e.message : (e as Error).message
          patch(n, { state: 'failed', error: why, keep: false, doing: undefined })
          // The helper being down fails every call the same way: say it once and stop.
          if (e instanceof AgentError && /npm run agent/.test(e.message)) {
            setError(e.message)
            stop.current?.abort()
          }
        }
      },
      signal,
    )
    setBusy(false)
  }

  const start = () => {
    const list: Item[] = names.map((name) => ({ name, state: 'waiting', keep: false }))
    setItems(list)
    setStep('seeds')
    draw(list, list.slice(0, SEEDS).map((_, i) => i))
  }
  const seeds = items.slice(0, SEEDS)
  const later = items.slice(SEEDS)
  const keptSeeds = seeds.filter((i) => i.keep && i.state === 'ready')
  // Seeds you didn't keep get drawn again; the kept ones stay as they are.
  const redrawSeeds = () => draw(items, seeds.map((x, i) => (x.keep && x.state === 'ready' ? -1 : i)).filter((i) => i >= 0))
  const rest = () => {
    setStep('rest')
    draw(items, items.map((x, i) => (x.state === 'waiting' ? i : -1)).filter((i) => i >= 0).slice(0, BATCH))
  }
  const retry = (n: number) => draw(items, [n])

  const add = () => {
    ed.addIcons(kept.map((i) => ({ name: i.name, size, shapes: i.draft!.shapes, more: i.more, tags: tag.trim() ? [tag.trim().toLowerCase()] : undefined })))
    dialog.current?.close()
  }

  const steps = names.length > SEEDS || later.length ? STEPS : STEPS.slice(0, 3)
  const at = steps.findIndex((x) => x.id === step)
  const canGo = (id: Step) => !started && (id === 'names' || (id === 'look' && names.length > 0))

  const tile = (it: Item, n: number) => (
    <li key={it.name} className={`gen-item ${it.state}${it.keep ? ' keep' : ''}`}>
      <label>
        <input type="checkbox" disabled={it.state !== 'ready'} checked={it.keep} onChange={() => patch(n, { keep: !it.keep })} aria-label={`Keep ${it.name}`} />
        <span className="gen-art">{it.draft ? <Thumb shapes={it.draft.shapes} size={size} strokeWidth={strokeWidth} px={48} label={it.name} /> : <span className="gen-wait">{it.state === 'drawing' ? '…' : ''}</span>}</span>
        <span className="gen-name" title={it.draft?.note || it.error}>
          {it.name}
          {it.state === 'waiting' && <small>Waiting</small>}
          {it.state === 'failed' && <small>{it.error}</small>}
          {it.doing && <small>{it.doing}…</small>}
          {it.draft && broken(it.draft) && <small>has problems</small>}
          {it.state === 'ready' && it.redrawn && <small>drawn again to match</small>}
          {it.draft && <LooksLike shapes={it.draft.shapes} size={size} strokeWidth={strokeWidth} lib={drawnLib} />}
          {it.state === 'ready' && it.draft?.why && <small title={it.draft.why}>below the library’s bar</small>}
          {it.state === 'ready' && !!it.issues?.length && <small title={it.issues.map((x) => x.message).join('\n')}>still off: {it.issues.map((x) => x.kind).join(', ')}</small>}
        </span>
      </label>
      {it.more && Object.keys(it.more).length > 0 && (
        <span className="gen-more">
          {Object.entries(it.more).map(([s, sh]) => (
            <Thumb key={s} shapes={sh} size={Number(s)} strokeWidth={styleStroke(ed.library.style, Number(s))} px={24} label={`${it.name} at ${s} px`} />
          ))}
        </span>
      )}
      {(it.state === 'ready' || it.state === 'failed') && !busy && (
        <button className="gen-retry" onClick={() => retry(n)} title="Draw this one again. Ticked ones stay.">
          Try again
        </button>
      )}
    </li>
  )

  const LEAD: Record<Step, string> = {
    names: 'Tick names in the starter sets, or type your own.',
    look: 'Choose what Claude matches. Your reference icons start picked.',
    seeds: `Claude draws the first ${Math.min(SEEDS, names.length || items.length)} on their own. Keep the ones that look right: they set the look for the rest.`,
    rest: `The rest are drawn to match the ones you kept, ${BATCH} at a time. Keep what you like, then add them.`,
  }

  return (
    <dialog ref={dialog} className="export-dialog gen-dialog" aria-labelledby="gen-title" onClose={onClose}>
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="gen-title">Add icons</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        <ol className="gen-steps" aria-label="Steps">
          {steps.map((x, n) => {
            const state = n < at ? 'done' : n === at ? 'now' : 'todo'
            return (
              <li key={x.id} className={state} aria-current={state === 'now' ? 'step' : undefined}>
                <button className="gen-step-btn" disabled={!canGo(x.id) || state === 'now'} onClick={() => setStep(x.id)}>
                  <span className="gen-num">{state === 'done' ? '✓' : n + 1}</span>
                  {x.label}
                  {x.id === 'names' && names.length > 0 && <small>{names.length}</small>}
                </button>
              </li>
            )
          })}
        </ol>
        <p className="gen-lead">{LEAD[step]}</p>

        {step === 'names' && starters.view}
        {step === 'names' && repeats.size > 0 && (
          <div className="gen-repeats" role="group" aria-label="Already in the library">
            <b>You already have {repeats.size === 1 ? 'this one' : `these ${repeats.size}`}</b>
            <ul>
              {[...repeats].map(([n, r]) => {
                const on = anyway.includes(n)
                return (
                  <li key={n}>
                    <Thumb shapes={shapesFor(r.icon, r.icon.source)} size={r.icon.source} strokeWidth={r.icon.variants[r.icon.source].strokeWidth} px={24} label={r.icon.name} />
                    <span>
                      <b>{n}</b> <small>{r.why}.</small>
                    </span>
                    <span className="seg" role="radiogroup" aria-label={`${n}: skip or make anyway`}>
                      <button role="radio" aria-checked={!on} className={on ? '' : 'on'} onClick={() => setAnyway(anyway.filter((x) => x !== n))}>
                        Skip
                      </button>
                      <button role="radio" aria-checked={on} className={on ? 'on' : ''} onClick={() => setAnyway([...anyway, n])}>
                        Make anyway
                      </button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {step === 'look' && (
          <>
            <div className="gen-guide">
              <span className="gen-guide-head">Claude matches</span>
              {candidates.length > 0 && (
                <>
                  <small>Pick up to {MAX_GUIDES}.</small>
                  <ul className="gen-refs gen-pickable" aria-label="Icons to match">
                    {candidates.map((r) => {
                      const on = chosen.includes(r.id)
                      return (
                        <li key={r.id}>
                          <button className={on ? 'gen-ref on' : 'gen-ref'} aria-pressed={on} disabled={!on && full} onClick={() => toggleRef(r.id)} title={on ? 'Claude matches this one' : full ? `Up to ${MAX_GUIDES}` : 'Match this one'}>
                            <Thumb shapes={r.shapes} size={size} strokeWidth={strokeWidth} px={32} label={r.name} />
                            <small>{r.name}</small>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
              {!refs.length && <small>No reference icons yet. Mark two or three you like with Use as reference in Style check, or drop a few SVGs below, so new ones match them.</small>}
              <div
                className={`gen-drop${dragging ? ' over' : ''}${dropped.length ? ' has' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  addSvgs(e.dataTransfer.files)
                }}
              >
                {dropped.length > 0 ? (
                  <ul className="gen-refs" aria-label="Dropped icons">
                    {dropped.map((d) => (
                      <li key={d.name}>
                        <Thumb shapes={svgToShapes(d.text, size)} size={size} strokeWidth={strokeWidth} px={32} label={d.name} />
                        <small>
                          {d.name}
                          <button className="link" aria-label={`Remove ${d.name}`} onClick={() => setDropped(dropped.filter((x) => x !== d))}>
                            ×
                          </button>
                        </small>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <b>Drop SVG icons to match</b>
                )}
                <small>From another set you like, or your app. They guide this batch only and aren't added.</small>
                <label className="theme-pick">
                  <input
                    type="file"
                    multiple
                    accept=".svg,image/svg+xml"
                    onChange={(e) => {
                      addSvgs(e.target.files)
                      e.target.value = ''
                    }}
                  />
                  Choose SVGs…
                </label>
                {dropNote && <small className="error">{dropNote}</small>}
              </div>
              {about && (
                <p>
                  <b>About this library:</b> {about}
                </p>
              )}
              {notes && (
                <p>
                  <b>Style notes:</b> {notes}
                </p>
              )}
              {!about && !notes && <small>No notes for Claude yet. Add them in the Style panel.</small>}
            </div>
            <label className="gen-field">
              <span>Notes for this batch (optional)</span>
              <input value={note} placeholder="Rounded, mostly outlines, one filled accent" onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="gen-row">
              <label className="gen-field">
                <span>Draw at</span>
                <select value={size} onChange={(e) => setSize(Number(e.target.value))}>
                  {sizes.map((s) => (
                    <option key={s} value={s}>
                      {s} px, stroke {styleStroke(ed.library.style, s)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="gen-field">
                <span>Tag them (optional)</span>
                <input value={tag} placeholder="weather" onChange={(e) => setTag(e.target.value)} />
              </label>
            </div>
            <label className="gen-check">
              <input type="checkbox" checked={check} onChange={(e) => setCheck(e.target.checked)} />
              <span>Check each against the library's style and draw it again if it's off</span>
            </label>
            {others.length > 0 && (
              <label className="gen-check">
                <input type="checkbox" checked={everySize} onChange={(e) => setEverySize(e.target.checked)} />
                <span>Also draw it at {others.map((s) => `${s}`).join(', ')} px, instead of scaling</span>
              </label>
            )}
            <p className="status">
              Every icon is a separate ask, {AT_ONCE} at a time{everySize ? ', plus one for each other size' : ''}
              {check ? ', plus one more for any that come out off style' : ''}.
            </p>
          </>
        )}

        {step === 'seeds' && <ul className="gen-tray">{seeds.map((it, n) => tile(it, n))}</ul>}

        {step === 'rest' && (
          <>
            {keptSeeds.length > 0 && (
              <div className="gen-matching">
                <small>Matching</small>
                {keptSeeds.map((it) => (
                  <Thumb key={it.name} shapes={it.draft!.shapes} size={size} strokeWidth={strokeWidth} px={28} label={it.name} />
                ))}
              </div>
            )}
            <ul className="gen-tray">{later.map((it, n) => tile(it, n + SEEDS))}</ul>
          </>
        )}

        {error && <p className="ex-note error">{error}</p>}
        <footer className="ex-foot">
          {started && <small className="gen-usage">{usageText(usage)}</small>}
          <span className="ex-gap" />
          {busy && <button onClick={() => stop.current?.abort()}>Stop</button>}
          {step === 'names' && (
            <>
              <button onClick={() => dialog.current?.close()}>Cancel</button>
              <button className="primary" disabled={!names.length} onClick={() => setStep('look')}>
                {names.length ? `Next: the look` : 'Pick some names'}
              </button>
            </>
          )}
          {step === 'look' && (
            <>
              <button onClick={() => setStep('names')}>Back</button>
              <button className="primary" disabled={!names.length} onClick={start}>
                {names.length > SEEDS ? `Draw the first ${SEEDS}` : `Draw ${names.length}`}
              </button>
            </>
          )}
          {step === 'seeds' && !busy && (
            <>
              {seeds.some((x) => !(x.keep && x.state === 'ready')) && (
                <button onClick={redrawSeeds} title="New drawings for the ones you haven’t ticked. Ticked ones stay.">
                  Try again on the unticked
                </button>
              )}
              {later.length > 0 ? (
                <button className="primary" disabled={!keptSeeds.length} title={keptSeeds.length ? 'The ones you kept guide these' : 'Keep at least one first, so the rest match it'} onClick={rest}>
                  {keptSeeds.length ? `Next: draw the rest (${later.length})` : 'Keep one to go on'}
                </button>
              ) : (
                <button className="primary" disabled={!kept.length} onClick={add}>
                  Add {kept.length} to the library
                </button>
              )}
            </>
          )}
          {step === 'rest' && !busy && (
            <>
              {waiting > 0 && (
                <button onClick={rest}>{waiting > BATCH ? `Draw the next ${BATCH} of ${waiting}` : `Draw the last ${waiting}`}</button>
              )}
              <button className="primary" disabled={!kept.length} onClick={add}>
                Add {kept.length} to the library
              </button>
            </>
          )}
        </footer>
      </div>
    </dialog>
  )
}

/** A warning when a new drawing looks almost the same as one the library has. */
function LooksLike({ shapes, size, strokeWidth, lib }: { shapes: Shape[]; size: number; strokeWidth: number; lib: Library }) {
  const twin = useMemo(() => lookAlike(shapes, size, strokeWidth, lib), [shapes, size, strokeWidth, lib])
  return twin ? <small className="gen-twin">{twin.why}</small> : null
}
