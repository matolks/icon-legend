import { useMemo, useState } from 'react'
import { namesToDraw, STARTER_SETS, starterNames } from './core/starters'
import { parseTitles } from './generate'

/**
 * Starter sets, each with its names in view. Ticking a set picks its names; unticking a name
 * leaves it out. Names the library already has are shown but can't be picked.
 */
export function useStarterPick(existing: string[]) {
  const [sets, setSets] = useState<string[]>([])
  const [off, setOff] = useState<Set<string>>(new Set())
  const [open, setOpen] = useState<string[]>([])
  const [own, setOwn] = useState('')
  const have = useMemo(() => new Set(existing.map((n) => n.trim().toLowerCase())), [existing])

  const ticked = starterNames(sets).filter((n) => !off.has(n))
  const names = namesToDraw(ticked, parseTitles(own), existing)

  const toggleSet = (id: string) => {
    const on = !sets.includes(id)
    setSets((now) => (on ? [...now, id] : now.filter((x) => x !== id)))
    if (on && !open.includes(id)) setOpen((now) => [...now, id])
  }
  const toggleName = (n: string) =>
    setOff((now) => {
      const next = new Set(now)
      if (!next.delete(n)) next.add(n)
      return next
    })
  const toggleOpen = (id: string) => setOpen((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]))

  const view = (
    <>
      <div className="gen-field">
        <span>Starter sets {names.length > 0 && <b className="starter-total">{names.length} picked</b>}</span>
        <ul className="starter-list" aria-label="Starter sets">
          {STARTER_SETS.map((s) => {
            const on = sets.includes(s.id)
            const shown = open.includes(s.id)
            const fresh = s.names.filter((n) => !have.has(n.toLowerCase()))
            return (
              <li key={s.id} className={on ? 'starter-set on' : 'starter-set'}>
                <div className="starter-head">
                  <label className="starter-pick">
                    <input type="checkbox" checked={on} disabled={!fresh.length} onChange={() => toggleSet(s.id)} />
                    <b>{s.name}</b>
                    <small>{fresh.length < s.names.length ? `${fresh.length} of ${s.names.length} new` : s.names.length}</small>
                  </label>
                  <span className="starter-blurb">{s.blurb}</span>
                  <button className="pv-link" aria-expanded={shown} onClick={() => toggleOpen(s.id)}>
                    {shown ? 'Hide names' : 'Show names'}
                  </button>
                </div>
                {shown && (
                  <ul className="starter-names">
                    {s.names.map((n) => {
                      const got = have.has(n.toLowerCase())
                      return (
                        <li key={n} className={got ? 'have' : undefined}>
                          <label title={got ? 'Already in this library' : undefined}>
                            <input type="checkbox" disabled={!on || got} checked={on && !got && !off.has(n)} onChange={() => toggleName(n)} />
                            {n}
                          </label>
                        </li>
                      )
                    })}
                  </ul>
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
