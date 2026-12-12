import { useEffect, useMemo, useRef, useState } from 'react'
import type { Icon, Library } from './core/model'
import { checkIncoming, prepareIncoming, sameLook, type Incoming, type IncomingRow } from './core/transfer'
import { readIndex, readLibrary } from './libraries'
import { Glyph } from './ProofStrip'

export type TransferVerb = 'Paste' | 'Copy' | 'Move'

const plural = (n: number) => `${n} ${n === 1 ? 'icon' : 'icons'}`

/**
 * Bring icons into another library: a paste, or Copy to library and Move to library from an
 * icon's menu. Without a target it asks which library first. Each icon is checked for repeats
 * there (rename or leave it out), and can take on that library's look or keep its own.
 */
export function TransferDialog({ incoming, target: given, verb, onDone, onClose }: { incoming: Incoming; target?: Library; verb: TransferVerb; onDone: (icons: Icon[], target: Library) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [target, setTarget] = useState<Library | undefined>(given)
  const libs = useMemo(() => readIndex(localStorage).libs.filter((l) => l.id !== incoming.from.id), [incoming.from.id])
  const [rows, setRows] = useState<IncomingRow[]>(() => (given ? checkIncoming(incoming.icons, given) : []))
  const differs = !!target && !sameLook(incoming.from.style, target.style)
  const [match, setMatch] = useState(true)
  const ready = useMemo(() => (target ? prepareIncoming(rows, target, differs && match) : { icons: [], notes: [] }), [rows, target, differs, match])
  const shown = useMemo(() => (target ? prepareIncoming(rows.map((r) => ({ ...r, keep: true })), target, differs && match).icons : []), [rows, target, differs, match])

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const choose = (id: string) => {
    const lib = readLibrary(localStorage, id)
    setTarget(lib)
    setRows(checkIncoming(incoming.icons, lib))
  }
  const edit = (i: number, patch: Partial<IncomingRow>) => setRows((rs) => rs.map((r, n) => (n === i ? { ...r, ...patch } : r)))
  const what = incoming.icons.length === 1 ? incoming.icons[0].name || 'Untitled' : plural(incoming.icons.length)
  const toName = target?.name || 'My icons'
  const fromName = incoming.from.name || 'My icons'
  const done = () => {
    if (!target || !ready.icons.length) return
    onDone(ready.icons, target)
    dialog.current?.close()
  }

  return (
    <dialog ref={dialog} className="export-dialog xfer-dialog" aria-labelledby="xfer-title" onClose={onClose}>
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="xfer-title">{target ? `${verb} ${what} to ${toName}` : `${verb} ${what} to…`}</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>

        {!target ? (
          libs.length ? (
            <ul className="xfer-libs" aria-label="Libraries">
              {libs.map((l) => (
                <li key={l.id}>
                  <button onClick={() => choose(l.id)}>
                    <b>{l.name}</b>
                    <small>{plural(l.count)}</small>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="gen-lead">There's no other library yet. Make one from the library menu, then come back.</p>
          )
        ) : (
          <>
            <p className="gen-lead">{verb === 'Move' ? `It leaves ${fromName}. ` : ''}Each one is checked against {toName} first.</p>
            <ul className="xfer-rows">
              {rows.map((r, i) => (
                <li key={r.icon.id} className={r.keep ? undefined : 'off'}>
                  <label className="xfer-keep" title={r.keep ? 'Leave this one out' : 'Bring this one'}>
                    <input type="checkbox" checked={r.keep} onChange={(e) => edit(i, { keep: e.target.checked })} />
                  </label>
                  <span className="xfer-art">{shown[i] && <Glyph icon={shown[i]} size={shown[i].source} display={32} />}</span>
                  <span className="xfer-main">
                    <input value={r.name} aria-label={`Name for ${r.icon.name || 'Untitled'}`} disabled={!r.keep} onChange={(e) => edit(i, { name: e.target.value })} />
                    {r.repeat && (
                      <small className="xfer-why">
                        {r.repeat.why}.{r.repeat.kind === 'same' ? ` Renamed to ${r.name}, or untick to skip it.` : r.repeat.kind === 'look' ? ' Left out unless you tick it.' : ''}
                      </small>
                    )}
                  </span>
                </li>
              ))}
            </ul>
            {differs && (
              <div className="xfer-look" role="radiogroup" aria-label="Look">
                <button role="radio" aria-checked={match} className={match ? 'chip on' : 'chip'} onClick={() => setMatch(true)} title={`Strokes, sizes, corners, paint and clear space from ${toName}`}>
                  Match {toName}
                </button>
                <button role="radio" aria-checked={!match} className={!match ? 'chip on' : 'chip'} onClick={() => setMatch(false)} title={`Keep the drawing as it is in ${fromName}`}>
                  Keep as drawn
                </button>
              </div>
            )}
            {ready.notes.length > 0 && (
              <ul className="xfer-notes">
                {ready.notes.map((n) => (
                  <li key={n} className="hint">
                    {n}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}

        <footer className="ex-foot">
          {target && !given && <button onClick={() => setTarget(undefined)}>Other library</button>}
          <span className="ex-gap" />
          <button onClick={() => dialog.current?.close()}>Cancel</button>
          {target && (
            <button className="primary" disabled={!ready.icons.length} onClick={done}>
              {verb} {plural(ready.icons.length)}
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}
