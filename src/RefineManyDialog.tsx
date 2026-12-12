import { useEffect, useMemo, useRef, useState } from 'react'
import { addUsage, AgentError, askRefineMany, NO_USAGE, usageText, type Draft, type SetResult, type Usage } from './agentClient'
import { isBlank } from './core/export'
import { lookHint } from './core/look'
import { shapesFor, styleSizes, type Icon, type Shape } from './core/model'
import { paintOf, REFINE_LEVELS, type RefineLevel } from './core/paint'
import { pickSiblings } from './core/siblings'
import { readPicks, recordPick, styleBarFor } from './core/taste'
import type { Editor } from './store'
import { Thumb } from './Thumb'

/** Up to this many icons go in one set: each is three asks, and they all see each other. */
export const MAX_SET = 12

const storage = () => (typeof localStorage === 'undefined' ? null : localStorage)

type Row = { id: string; versions: Draft[]; pick: number | null; note: string; busy: boolean }

/** How many rows have no option picked yet, which Try again draws again. */
export const unpicked = (rows: Row[]) => rows.filter((r) => r.pick === null && !r.busy).length

/**
 * Refine several icons as one set. Claude sees all of them together, plus a few of the
 * library's own, so they come back matching each other. Each icon gets three options; pick
 * one per row or leave it as it is, then Keep applies every pick as one undo step.
 */
export function RefineManyDialog({ ed, onClose, start }: { ed: Editor; onClose: () => void; start?: string[] }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const sizes = styleSizes(ed.library.style)
  const [size, setSize] = useState(() => (sizes.includes(ed.size) ? ed.size : sizes[0]))
  const usable = useMemo(() => ed.library.icons.filter((i) => !isBlank(i) && i.variants[size] && shapesFor(i, size).length), [ed.library.icons, size])
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(start ?? []))
  const [level, setLevel] = useState<RefineLevel>('clean')
  const [direction, setDirection] = useState('')
  const [rows, setRows] = useState<Row[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [usage, setUsage] = useState<Usage>(NO_USAGE)
  const stop = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
    return () => stop.current?.abort()
  }, [])

  const picked = usable.filter((i) => chosen.has(i.id))
  const allOn = usable.length > 0 && usable.every((i) => chosen.has(i.id))
  const full = picked.length >= MAX_SET
  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id) && next.size < MAX_SET) next.add(id)
    setChosen(next)
  }
  const toggleAll = () => setChosen(new Set(allOn ? [] : usable.slice(0, MAX_SET).map((i) => i.id)))

  const iconOf = (id: string) => ed.library.icons.find((i) => i.id === id)
  const strokeOf = (i: Icon) => i.variants[size]?.strokeWidth ?? 2
  // Each row shows the drawing as it is now, or the option picked for it.
  const current = (r: Row): Shape[] => (r.pick === null ? shapesFor(iconOf(r.id)!, size) : r.versions[r.pick].shapes)

  /** Ask for the given icons, with the whole set as context. */
  const ask = async (ids: string[], set: Row[] | null) => {
    if (!ids.length) return
    setBusy(true)
    setError('')
    const base = set ?? ids.map((id) => ({ id, versions: [], pick: null, note: '', busy: true }))
    setRows(base.map((r) => (ids.includes(r.id) ? { ...r, busy: true } : r)))
    stop.current = new AbortController()
    try {
      // Every icon in the set goes along, so the ones asked for match the rest as they now stand.
      const all = base.map((r) => iconOf(r.id)!).filter(Boolean)
      const want = all.filter((i) => ids.includes(i.id))
      const others = set ? set.filter((r) => !ids.includes(r.id)).map((r) => ({ id: r.id, name: iconOf(r.id)?.name || 'Untitled', shapes: current(r) })) : []
      const firstTags = want[0]?.tags
      const res = await askRefineMany(
        {
          icons: [
            ...want.map((i) => ({ id: i.id, name: i.name || 'Untitled', shapes: shapesFor(i, size), paint: paintOf(i, size, ed.library.style), strokeWidth: strokeOf(i) })),
            // Only seen, never redrawn: sent as library context below instead.
          ],
          size,
          strokeWidth: want[0] ? strokeOf(want[0]) : 2,
          level,
          ask: [direction.trim(), lookHint({ ...ed.library.style, paint: undefined }, size)].filter(Boolean).join(' ') || undefined,
          siblings: [...others, ...pickSiblings(ed.library, size, undefined, firstTags ?? [])].filter((s, n, a) => a.findIndex((x) => x.name === s.name) === n).slice(0, 4),
          count: 3,
          // The library's bar for the set; the server finds each icon's closest neighbours itself.
          style: styleBarFor(ed.library, size, { picks: readPicks(storage(), ed.library) }),
        },
        stop.current.signal,
      )
      setUsage((u) => addUsage(u, res.usage))
      const byId = new Map<string, SetResult>(res.results.map((r) => [r.id, r]))
      setRows(
        base.map((r) => {
          const got = byId.get(r.id)
          if (!ids.includes(r.id) || !got) return { ...r, busy: false }
          const held = got.held ?? []
          const why = [...new Set(held.map((d) => d.why).filter(Boolean))].join('; ')
          // Nothing beat the bar: show what was held back, with why, rather than an empty row.
          const versions = got.versions.length ? got.versions : held
          const note =
            got.error ??
            (got.versions.length
              ? [got.strayed ? `${got.strayed} lost the icon’s shape and were left out.` : '', held.length ? `${held.length} held back: ${why}.` : ''].filter(Boolean).join(' ')
              : held.length
                ? `None beat the drawing and the library (${why}). These are shown anyway.`
                : 'Nothing came back that kept the icon’s shape. Try again, or use Redraw.')
          return { id: r.id, versions, pick: null, note, busy: false }
        }),
      )
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof AgentError ? e.message : 'Something went wrong talking to the helper.')
      setRows((now) => (now ?? base).map((r) => ({ ...r, busy: false })))
      if (!set) setRows(null)
    } finally {
      setBusy(false)
    }
  }

  const picks = (rows ?? []).filter((r) => r.pick !== null)
  const keep = () => {
    if (!picks.length) return
    // Teach the style score: each pick against the options passed over.
    for (const r of picks) recordPick(storage(), ed.library, r.versions[r.pick!].shapes, r.versions.filter((_, n) => n !== r.pick).map((v) => v.shapes), size, strokeOf(iconOf(r.id)!))
    ed.setManyShapes(picks.map((r) => ({ id: r.id, size, shapes: r.versions[r.pick!].shapes })))
    dialog.current?.close()
  }
  const again = (ids: string[]) => {
    for (const r of rows ?? []) if (ids.includes(r.id) && r.versions.length) recordPick(storage(), ed.library, null, r.versions.map((v) => v.shapes), size, strokeOf(iconOf(r.id)!))
    return ask(ids, rows)
  }
  const left = (rows ?? []).filter((r) => r.pick === null && !r.busy).map((r) => r.id)
  const setPick = (id: string, pick: number | null) => setRows((now) => now && now.map((r) => (r.id === id ? { ...r, pick } : r)))

  return (
    <dialog
      ref={dialog}
      className="export-dialog refine-many"
      aria-labelledby="refine-many-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current && !busy && !rows) dialog.current.close()
      }}
    >
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="refine-many-title">Refine several icons</h2>
          <button aria-label="Close without saving" title="Close without saving anything" className="ex-x" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>

        {!rows ? (
          <>
            <p className="ex-note">Claude refines them together, each seeing the others, so they come back matching in stroke, corners, size and detail.</p>
            {sizes.length > 1 && (
              <div className="ask-level" role="radiogroup" aria-label="Size">
                {sizes.map((s) => (
                  <button key={s} role="radio" aria-checked={size === s} className={size === s ? 'chip on' : 'chip'} onClick={() => setSize(s)}>
                    {s} px
                  </button>
                ))}
              </div>
            )}
            <div className="ask-level" role="radiogroup" aria-label="How far Refine goes">
              {REFINE_LEVELS.map((l) => (
                <button key={l.id} role="radio" aria-checked={level === l.id} className={level === l.id ? 'chip on' : 'chip'} onClick={() => setLevel(l.id)} title={l.hint}>
                  {l.label}
                </button>
              ))}
            </div>
            <input className="ask-input" value={direction} placeholder="Direction, like “rounder” or “fewer parts” (optional)" onChange={(e) => setDirection(e.target.value)} />
            <label className="ex-all">
              <input
                type="checkbox"
                checked={allOn}
                disabled={!usable.length}
                ref={(el) => {
                  if (el) el.indeterminate = picked.length > 0 && !allOn
                }}
                onChange={toggleAll}
              />
              <span>Select all</span>
              <span className="ex-count">
                {picked.length} of {usable.length} selected{full ? `, up to ${MAX_SET}` : ''}
              </span>
            </label>
            <ul className="ex-list">
              {usable.map((i) => (
                <li key={i.id}>
                  <label>
                    <input type="checkbox" checked={chosen.has(i.id)} disabled={!chosen.has(i.id) && full} onChange={() => toggle(i.id)} />
                    <Thumb shapes={shapesFor(i, size)} size={size} strokeWidth={strokeOf(i)} px={28} label={i.name || 'Untitled'} />
                    <span>{i.name || 'Untitled'}</span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="ex-note">Pick one option per icon, or leave it on As is. Nothing changes until you press Keep.</p>
            <ul className="rm-rows">
              {rows.map((r) => {
                const icon = iconOf(r.id)
                if (!icon) return null
                const sw = strokeOf(icon)
                return (
                  <li key={r.id} className="rm-row">
                    <span className="rm-name">{icon.name || 'Untitled'}</span>
                    <span className="rm-opts" role="radiogroup" aria-label={`Options for ${icon.name || 'Untitled'}`}>
                      <button role="radio" aria-checked={r.pick === null} className={r.pick === null ? 'ask-tab on' : 'ask-tab'} onClick={() => setPick(r.id, null)} title="Leave this icon as it is">
                        <span className="ask-tab-art">
                          <Thumb shapes={shapesFor(icon, size)} size={size} strokeWidth={sw} px={44} label={`${icon.name}, as it is`} />
                        </span>
                        <span className="ask-tab-label">As is</span>
                      </button>
                      {r.busy
                        ? [0, 1, 2].map((n) => (
                            <span key={n} className="ask-tab drawing" aria-hidden="true">
                              <span className="ask-tab-art" />
                              <span className="ask-tab-label">Drawing…</span>
                            </span>
                          ))
                        : r.versions.map((v, n) => {
                            const bad = v.errors.length + v.findings.filter((f) => f.level === 'error').length
                            return (
                              <button key={n} role="radio" aria-checked={r.pick === n} className={r.pick === n ? 'ask-tab on' : 'ask-tab'} onClick={() => setPick(r.id, n)} title={[v.score !== undefined ? `Style score ${v.score}` : '', v.why ? `Held back: ${v.why}` : '', v.note, ...v.findings.filter((f) => f.level === 'error').map((f) => f.message)].filter(Boolean).join('\n')}>
                                <span className="ask-tab-art">
                                  <Thumb shapes={v.shapes} size={size} strokeWidth={sw} px={44} label={`${icon.name}, option ${n + 1}`} />
                                </span>
                                <span className="ask-tab-label">
                                  {n + 1}
                                  {bad ? ' · check' : ''}
                                </span>
                              </button>
                            )
                          })}
                    </span>
                    {!r.busy && !busy && (
                      <button className="link" onClick={() => again([r.id])} title="Draw three new options for this icon only">
                        Try again
                      </button>
                    )}
                    {r.note && <small className="hint">{r.note}</small>}
                  </li>
                )
              })}
            </ul>
          </>
        )}

        {error && <p className="ex-note error">{error}</p>}
        <footer className="ex-foot">
          {usage !== NO_USAGE && <small className="gen-usage">{usageText(usage)}</small>}
          <span className="ex-gap" />
          {busy ? (
            <button onClick={() => stop.current?.abort()}>Stop</button>
          ) : !rows ? (
            <>
              <button onClick={() => dialog.current?.close()}>Cancel</button>
              <button className="primary" disabled={!picked.length} onClick={() => ask(picked.map((i) => i.id), null)}>
                {picked.length ? `Refine ${picked.length}` : 'Pick some icons'}
              </button>
            </>
          ) : (
            <>
              <button onClick={() => dialog.current?.close()} title="Close and leave every icon as it was">
                Close without saving
              </button>
              {left.length > 0 && (
                <button onClick={() => again(left)} title="New options for the icons still on As is. The ones you picked stay.">
                  Try again on {left.length} not picked
                </button>
              )}
              <button className="primary" disabled={!picks.length} onClick={keep} title="Replace those icons with the options you picked. ⌘Z undoes it.">
                {picks.length ? `Keep ${picks.length} picked` : 'Pick an option to keep'}
              </button>
            </>
          )}
        </footer>
      </div>
    </dialog>
  )
}
