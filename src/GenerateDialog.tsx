import { useEffect, useRef, useState } from 'react'
import { AgentError, askMake, usageText, type Draft, type StyleIcon, type Usage } from './agentClient'
import { styleSizes, styleStroke } from './core/model'
import { lookHint } from './core/look'
import { namesToDraw, STARTER_SETS } from './core/starters'
import { pickSiblings, referenceSiblings } from './core/siblings'
import { parseTitles, pool } from './generate'
import type { Editor } from './store'
import { Thumb } from './Thumb'

type Item = { name: string; state: 'waiting' | 'drawing' | 'ready' | 'failed'; draft?: Draft; error?: string; keep: boolean }

const SEEDS = 4
const AT_ONCE = 3
const ZERO: Usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

/**
 * Make a set of icons from a list of names. The first few are drawn alone so you can settle
 * the look; the ones you keep then guide the rest. Nothing joins the library until you add
 * them, and adding is one undo step.
 */
export function GenerateDialog({ ed, initialNames, onClose }: { ed: Editor; initialNames?: string[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sizes = styleSizes(ed.library.style)
  const have = () => ed.library.icons.map((i) => i.name)
  const [text, setText] = useState(() => namesToDraw(initialNames ?? [], [], have()).join('\n'))
  const [size, setSize] = useState(sizes.includes(16) ? 16 : sizes[0])
  const [tag, setTag] = useState('')
  const [note, setNote] = useState('')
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

  const draw = async (list: Item[], which: number[]) => {
    setBusy(true)
    setError('')
    stop.current = new AbortController()
    const siblings = guides(list)
    const hint = [note.trim(), tag.trim() && `These are all "${tag.trim()}" icons.`, lookHint(ed.library.style, size)].filter(Boolean).join(' ') || undefined
    await pool(
      which,
      AT_ONCE,
      async (n) => {
        patch(n, { state: 'drawing', error: undefined })
        try {
          const m = await askMake({ name: list[n].name, size, strokeWidth, ask: hint, siblings, count: 1 }, stop.current!.signal)
          const d = m.versions[0]
          const bad = d.errors.length > 0 || d.findings.some((f) => f.level === 'error')
          patch(n, { state: 'ready', draft: d, keep: !bad })
          setUsage((u) => ({ input: u.input + m.usage.input, output: u.output + m.usage.output, cacheRead: u.cacheRead + m.usage.cacheRead, cacheWrite: u.cacheWrite + m.usage.cacheWrite }))
        } catch (e) {
          const why = (e as Error).name === 'AbortError' ? 'Stopped.' : e instanceof AgentError ? e.message : (e as Error).message
          patch(n, { state: 'failed', error: why, keep: false })
          // The helper being down fails every call the same way: say it once and stop.
          if (e instanceof AgentError && /npm run agent/.test(e.message)) {
            setError(e.message)
            stop.current?.abort()
          }
        }
      },
      stop.current.signal,
    )
    setBusy(false)
  }

  const start = () => {
    const list: Item[] = names.map((name) => ({ name, state: 'waiting', keep: false }))
    setItems(list)
    draw(list, list.slice(0, SEEDS).map((_, i) => i))
  }
  const rest = () => draw(items, items.map((x, i) => (x.state === 'waiting' ? i : -1)).filter((i) => i >= 0))
  const retry = (n: number) => draw(items, [n])

  const add = () => {
    ed.addIcons(kept.map((i) => ({ name: i.name, size, shapes: i.draft!.shapes, tags: tag.trim() ? [tag.trim().toLowerCase()] : undefined })))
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
            <p className="status">
              {names.length > SEEDS
                ? `The first ${SEEDS} are drawn alone so you can settle the look. The ones you keep then guide the other ${names.length - SEEDS}.`
                : 'Each one is drawn once. Keep the ones you like.'}{' '}
              Every icon is a separate ask, {AT_ONCE} at a time.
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
                    {it.draft && (it.draft.errors.length > 0 || it.draft.findings.some((f) => f.level === 'error')) && <small>has problems</small>}
                  </span>
                </label>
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
              Draw the other {waiting}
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
