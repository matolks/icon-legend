import { useMemo, useState } from 'react'
import { missingPartners, namesToDraw, STARTER_SETS, suggestSets } from './core/starters'
import { parseTitles } from './generate'

type Row = { id: string; name: string; blurb: string; names: string[]; why?: Record<string, string> }
const GAPS = 'gaps'
const key = (n: string) => n.trim().toLowerCase()

/**
 * Starter sets, each with every name in view and its own tick. A set's box picks all of its
 * names or none, and shows a dash when only some are picked. Names the library already has
 * are shown but can't be picked. Sets the library's description points to come first and
 * start open, and so do icons that usually come with ones it has (Pause with Play). Names
 * passed in start picked; any that aren't in a set go in the box for your own.
 */
export function useStarterPick(existing: string[], about = '', initial: string[] = []) {
  const suggested = useMemo(() => suggestSets(about, existing.length), [about, existing.length])
  const gaps = useMemo(() => missingPartners(existing), [existing])
  const have = useMemo(() => new Set(existing.map(key)), [existing])
  const rows: Row[] = [
    ...(gaps.length
      ? [{ id: GAPS, name: 'Fill the gaps', blurb: `Icons that usually come with ones you have, like ${gaps[0].name} with ${gaps[0].because}.`, names: gaps.map((g) => g.name), why: Object.fromEntries(gaps.map((g) => [g.name, `Goes with ${g.because}`])) }]
      : []),
    ...[...STARTER_SETS].sort((a, b) => Number(suggested.includes(b.id)) - Number(suggested.includes(a.id))),
  ]
  const known = new Set(rows.flatMap((r) => r.names.map(key)))

  const [picked, setPicked] = useState<Set<string>>(() => new Set(initial.map(key).filter((k) => known.has(k))))
  const [own, setOwn] = useState(() => initial.filter((n) => !known.has(key(n))).join('\n'))
  const [open, setOpen] = useState<string[]>(() => rows.filter((r) => r.id === GAPS || r.names.some((n) => picked.has(key(n)))).map((r) => r.id))

  // In the order the sets are listed, each once, then your own.
  const ticked = rows.flatMap((r) => r.names.filter((n) => picked.has(key(n))))
  const names = namesToDraw(ticked, parseTitles(own), existing)

  const fresh = (r: Row) => r.names.filter((n) => !have.has(key(n)))
  const setAll = (r: Row, on: boolean) => {
    setPicked((now) => {
      const next = new Set(now)
      for (const n of fresh(r)) on ? next.add(key(n)) : next.delete(key(n))
      return next
    })
    if (on && !open.includes(r.id)) setOpen((now) => [...now, r.id])
  }
  const toggleName = (n: string) =>
    setPicked((now) => {
      const next = new Set(now)
      if (!next.delete(key(n))) next.add(key(n))
      return next
    })
  const toggleOpen = (id: string) => setOpen((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))
  const allOpen = open.length >= rows.length

  const view = (
    <>
      <div className="gen-field">
        <span className="starter-bar">
          <span>Starter sets</span>
          {names.length > 0 && <b className="starter-total">{names.length} picked</b>}
          <span className="ex-gap" />
          <button className="pv-link" onClick={() => setOpen(allOpen ? [] : rows.map((r) => r.id))}>
            {allOpen ? 'Hide all names' : 'Show all names'}
          </button>
          {picked.size > 0 && (
            <button className="pv-link" onClick={() => setPicked(new Set())}>
              Clear
            </button>
          )}
        </span>
        <ul className="starter-list" aria-label="Starter sets">
          {rows.map((s) => {
            const can = fresh(s)
            const count = can.filter((n) => picked.has(key(n))).length
            const all = can.length > 0 && count === can.length
            const shown = open.includes(s.id)
            return (
              <li key={s.id} className={count ? 'starter-set on' : 'starter-set'}>
                <div className="starter-head">
                  <label className="starter-pick">
                    <input
                      type="checkbox"
                      checked={all}
                      ref={(el) => {
                        if (el) el.indeterminate = count > 0 && !all
                      }}
                      disabled={!can.length}
                      onChange={() => setAll(s, !all)}
                      aria-label={`All of ${s.name}`}
                    />
                    <b>{s.name}</b>
                    <small>{count ? `${count} of ${can.length}` : can.length < s.names.length ? `${can.length} of ${s.names.length} new` : s.names.length}</small>
                  </label>
                  {suggested.includes(s.id) && <span className="starter-tag">Suggested</span>}
                  <span className="starter-blurb">{s.blurb}</span>
                  <button className="pv-link" aria-expanded={shown} onClick={() => toggleOpen(s.id)}>
                    {shown ? 'Hide names' : 'Show names'}
                  </button>
                </div>
                {shown && (
                  <>
                    <div className="starter-quick">
                      <button className="pv-link" disabled={all || !can.length} onClick={() => setAll(s, true)}>
                        Select all
                      </button>
                      <button className="pv-link" disabled={!count} onClick={() => setAll(s, false)}>
                        Select none
                      </button>
                    </div>
                    <ul className="starter-names">
                      {s.names.map((n) => {
                        const got = have.has(key(n))
                        return (
                          <li key={n} className={got ? 'have' : undefined}>
                            <label title={got ? 'Already in this library' : s.why?.[n]}>
                              <input type="checkbox" disabled={got} checked={!got && picked.has(key(n))} onChange={() => toggleName(n)} />
                              {n}
                            </label>
                          </li>
                        )
                      })}
                    </ul>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </div>
      <label className="gen-field">
        <span>Your own names, one per line (optional)</span>
        <textarea rows={3} value={own} placeholder={'Invoice\nTeam calendar'} onChange={(e) => setOwn(e.target.value)} />
      </label>
    </>
  )
  return { names, view }
}
