import { useEffect, useRef, useState } from 'react'
import { AgentError, askMake, usageText, type Draft, type StyleIcon, type Usage } from './agentClient'
import { draftFit, fitScore, redrawHint, typicalOf, type FitIssue } from './core/fit'
import { scaleShapes, styleSizes, styleStroke, type Shape } from './core/model'
import { lookHint } from './core/look'
import { namesToDraw, STARTER_SETS } from './core/starters'
import { pickSiblings, referenceSiblings } from './core/siblings'
import { parseTitles, pool } from './generate'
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

const broken = (d: Draft) => d.errors.length > 0 || d.findings.some((f) => f.level === 'error')

/**
 * Make a set of icons from a list of names. The first few are drawn alone so you can settle
 * the look; the ones you keep then guide the rest. Each drawing is checked against the
 * library's style and drawn once more when it's off. It can also be drawn at every size the
 * library uses. Nothing joins the library until you add them, and adding is one undo step.
 */
export function GenerateDialog({ ed, initialNames, onClose }: { ed: Editor; initialNames?: string[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sizes = styleSizes(ed.library.style)
  const have = () => ed.library.icons.map((i) => i.name)
  const [text, setText] = useState(() => namesToDraw(initialNames ?? [], [], have()).join('\n'))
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

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    return () => stop.current?.abort()
  }, [])

  const names = parseTitles(text)
  // A starter set adds its names below what's there, skipping any already listed or drawn.
  const addSet = (id: string) => {
    const set = STARTER_SETS.find((s) => s.id === id)
    if (set) setText(namesToDraw(names, set.names, have()).join('\n'))
  }
  const strokeWidth = styleStroke(ed.library.style, size)
  const others = sizes.filter((s) => s !== size)
  const refs = referenceSiblings(ed.library, size)
  const about = ed.library.style?.about?.trim()
  const notes = ed.library.style?.notes?.trim()
  const started = items.length > 0
  const waiting = items.filter((i) => i.state === 'waiting').length
  const kept = items.filter((i) => i.keep && i.state === 'ready')

  const patch = (n: number, p: Partial<Item>) => setItems((now) => now.map((x, i) => (i === n ? { ...x, ...p } : x)))

  /** The style guide for a round: the library's reference icons, icons you kept here, then a few others. */
  const guides = (list: Item[]): StyleIcon[] => {
    const mine = list.filter((i) => i.keep && i.state === 'ready' && i.draft).map((i) => ({ name: i.name, shapes: i.draft!.shapes }))
    // Reference icons always go; the ones kept here come next, then others from the library.
    const refs = referenceSiblings(ed.library, size)
    const lib = pickSiblings(ed.library, size).slice(refs.length)
    return [...refs, ...mine, ...lib].slice(0, Math.max(3, refs.length))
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
      const m = await askMake({ name, size: s, strokeWidth: styleStroke(ed.library.style, s), ask: ask || undefined, siblings: guide, count: 1 }, signal)
      addUsage(m)
      return m.versions[0]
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
          if (issues.length && !broken(d) && !signal.aborted) {
            patch(n, { draft: d, doing: 'Off style, drawing again' })
            try {
              const again = await one(name, size, `${hintAt(size)} ${redrawHint(issues)}`, siblings)
              const after = draftFit(again.shapes, size, ed.library, typical)
              if (!broken(again) && fitScore(after) < fitScore(issues)) {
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
    draw(list, list.slice(0, SEEDS).map((_, i) => i))
  }
  const rest = () => draw(items, items.map((x, i) => (x.state === 'waiting' ? i : -1)).filter((i) => i >= 0).slice(0, BATCH))
  const retry = (n: number) => draw(items, [n])

  const add = () => {
    ed.addIcons(kept.map((i) => ({ name: i.name, size, shapes: i.draft!.shapes, more: i.more, tags: tag.trim() ? [tag.trim().toLowerCase()] : undefined })))
    dialog.current?.close()
  }

  return (
    <dialog ref={dialog} className="export-dialog gen-dialog" aria-labelledby="gen-title" onClose={onClose}>
      <div className="ex-body">
        <h2 id="gen-title">Make icons from names</h2>
        {!started ? (
          <>
            <label className="gen-field">
              <span>Names, one per line</span>
              <textarea rows={7} value={text} placeholder={'Bell\nCalendar\nWeather alert'} onChange={(e) => setText(e.target.value)} autoFocus />
            </label>
            <label className="gen-field gen-sets">
              <span>Add a starter set</span>
              <select value="" onChange={(e) => addSet(e.target.value)}>
                <option value="">Pick a set…</option>
                {STARTER_SETS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.names.length})
                  </option>
                ))}
              </select>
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
            <label className="gen-field">
              <span>Style notes (optional)</span>
              <input value={note} placeholder="Rounded, mostly outlines, one filled accent" onChange={(e) => setNote(e.target.value)} />
            </label>
            <div className="gen-guide">
              <span className="gen-guide-head">Claude matches</span>
              {refs.length ? (
                <ul className="gen-refs">
                  {refs.map((r) => (
                    <li key={r.name}>
                      <Thumb shapes={r.shapes} size={size} strokeWidth={strokeWidth} px={32} label={r.name} />
                      <small>{r.name}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <small>No reference icons yet. Mark two or three you like with Use as reference in Style check, so new ones match them.</small>
              )}
              {about && <p><b>About this library:</b> {about}</p>}
              {notes && <p><b>Style notes:</b> {notes}</p>}
              {!about && !notes && <small>No notes for Claude yet. Add them in the Style panel.</small>}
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
              {names.length > SEEDS
                ? `The first ${SEEDS} are drawn alone, from your reference icons, so you can settle the look. The ones you keep then guide the other ${names.length - SEEDS}${names.length - SEEDS > BATCH ? `, ${BATCH} at a time` : ''}.`
                : 'Each one is drawn once. Keep the ones you like.'}{' '}
              Every icon is a separate ask, {AT_ONCE} at a time{everySize ? `, plus one for each other size` : ''}{check ? ', plus one more for any that come out off style' : ''}.
            </p>
          </>
        ) : (
          <ul className="gen-tray">
            {items.map((it, n) => (
              <li key={it.name} className={`gen-item ${it.state}${it.keep ? ' keep' : ''}`}>
                <label>
                  <input type="checkbox" disabled={it.state !== 'ready'} checked={it.keep} onChange={() => patch(n, { keep: !it.keep })} aria-label={`Keep ${it.name}`} />
                  <span className="gen-art">{it.draft ? <Thumb shapes={it.draft.shapes} size={size} strokeWidth={strokeWidth} px={48} label={it.name} /> : <span className="gen-wait">{it.state === 'drawing' ? '…' : ''}</span>}</span>
                  <span className="gen-name" title={it.draft?.note || it.error}>
                    {it.name}
                    {it.state === 'failed' && <small>{it.error}</small>}
                    {it.doing && <small>{it.doing}…</small>}
                    {it.draft && broken(it.draft) && <small>has problems</small>}
                    {it.state === 'ready' && it.redrawn && <small>drawn again to match</small>}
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
                  <button className="gen-retry" onClick={() => retry(n)} title="Draw this one again">
                    Again
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {error && <p className="ex-note error">{error}</p>}
        <footer className="ex-foot">
          {started && <small className="gen-usage">{usageText(usage)}</small>}
          <span className="ex-gap" />
          {busy && <button onClick={() => stop.current?.abort()}>Stop</button>}
          <button onClick={() => dialog.current?.close()}>{started ? 'Close' : 'Cancel'}</button>
          {!started && (
            <button className="primary" disabled={!names.length} onClick={start}>
              {names.length > SEEDS ? `Draw the first ${SEEDS}` : `Draw ${names.length || ''}`.trim()}
            </button>
          )}
          {started && !busy && waiting > 0 && (
            <button className={kept.length ? 'primary' : ''} onClick={rest} title={kept.length ? 'The ones you kept guide these' : 'Keep a few first so the rest match them'}>
              {waiting > BATCH ? `Draw the next ${BATCH} of ${waiting}` : `Draw the other ${waiting}`}
            </button>
          )}
          {started && !busy && (waiting === 0 || kept.length > 0) && (
            <button className={waiting === 0 ? 'primary' : ''} disabled={!kept.length} onClick={add}>
              Add {kept.length} to the library
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}
