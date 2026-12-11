import { useEffect, useMemo, useRef, useState } from 'react'
import { fixesFor, issueKey, markedFine, outliers, redrawHint, styleFit, type FitIssue } from './core/fit'
import { restyleIcon } from './core/look'
import { shapesFor, type Icon } from './core/model'
import { referencesOf, toggleReference } from './core/siblings'
import { Panel } from './Panel'
import type { Editor } from './store'
import { Thumb } from './Thumb'

function Issues({ issues }: { issues: FitIssue[] }) {
  return (
    <ul className="fit-issues">
      {issues.map((i) => (
        <li key={i.kind}>
          {i.message}
          {!i.fix && <small> Fix by hand.</small>}
        </li>
      ))}
    </ul>
  )
}

/** Mark or unmark an icon as one Claude matches first. Says so when there are already four. */
function RefButton({ ed, icon, say }: { ed: Editor; icon: Icon; say: (m: string) => void }) {
  const on = (ed.library.style?.references ?? []).includes(icon.id)
  return (
    <button
      className={on ? 'fit-ref on' : 'fit-ref'}
      aria-pressed={on}
      title="Claude matches reference icons first whenever it draws in this library"
      onClick={() => {
        const next = toggleReference(ed.library, icon.id)
        if (!next) return say('There are already 4 reference icons. Unmark one first.')
        ed.setReferences(next)
      }}
    >
      {on ? '★ Reference' : '☆ Use as reference'}
    </button>
  )
}

/**
 * In Ask Claude's Style tips: how this icon fits the library's style, a fix where one is
 * automatic, and, with onRedraw, three redrawn versions that fix the rest.
 */
export function StyleTips({ ed, say, onRedraw, busy }: { ed: Editor; say: (m: string) => void; onRedraw?: (hint: string) => void; busy?: boolean }) {
  const { icon, library } = ed
  const issues = useMemo(() => styleFit(icon, library), [icon, library])
  const fixes = fixesFor(issues)
  const fine = issues.length > 0 && markedFine(library, icon.id, issues)
  return (
    <div className="style-tips">
      {issues.length ? <Issues issues={issues} /> : <p className="hint">Fits the library’s style.</p>}
      {fine && <p className="hint">You marked this fine as is, so the Style check leaves it out.</p>}
      <div className="row end">
        <RefButton ed={ed} icon={icon} say={say} />
        {fixes.length > 0 && (
          <button
            onClick={() => {
              ed.fixToStyle([{ id: icon.id, fields: fixes }])
              say('Fixed to the library’s style. ⌘Z undoes it.')
            }}
          >
            Fix to style
          </button>
        )}
        {onRedraw && issues.length > 0 && (
          <button className="primary" disabled={busy} title="Claude draws it three ways that fix what’s off; you pick one" onClick={() => onRedraw(redrawHint(issues))}>
            Redraw to fit
          </button>
        )}
      </div>
    </div>
  )
}

/** The same tips as a panel of their own. */
export function StyleFitPanel({ ed, say }: { ed: Editor; say: (m: string) => void }) {
  const { icon, library } = ed
  const issues = useMemo(() => styleFit(icon, library), [icon, library])
  const fine = issues.length > 0 && markedFine(library, icon.id, issues)
  return (
    <Panel id="style-fit" title="Style fit" meta={!issues.length ? 'Fits' : fine ? 'Marked fine' : `${issues.length} off`}>
      <StyleTips ed={ed} say={say} />
    </Panel>
  )
}

/**
 * On Home: every icon that doesn't fit the style, with its issues, a fix for each one that
 * can be fixed automatically, and the reference icons Claude matches.
 */
export function StyleCheck({ ed, onOpen, onClose }: { ed: Editor; onOpen: (id: string) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [note, setNote] = useState('')
  const [showFine, setShowFine] = useState(false)
  const all = useMemo(() => outliers(ed.library, true), [ed.library])
  const list = showFine ? all : all.filter((x) => !x.fine)
  const fineCount = all.filter((x) => x.fine).length
  // What Fix would make of each icon, shown beside it.
  const afters = useMemo(() => {
    const out = new Map<string, Icon>()
    for (const x of list) {
      const fixes = fixesFor(x.issues)
      if (fixes.length) out.set(x.icon.id, restyleIcon(x.icon, ed.library.style ?? {}, fixes).icon)
    }
    return out
  }, [list, ed.library.style])
  const refs = referencesOf(ed.library)
  const fixable = list.filter((x) => !x.fine && fixesFor(x.issues).length)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const art = (icon: Icon) => <Thumb shapes={shapesFor(icon, icon.source)} size={icon.source} strokeWidth={icon.variants[icon.source].strokeWidth} px={36} label={icon.name} />
  const fixAll = () => {
    ed.fixToStyle(fixable.map((x) => ({ id: x.icon.id, fields: fixesFor(x.issues) })))
    setNote(`Fixed ${fixable.length} ${fixable.length === 1 ? 'icon' : 'icons'}. ⌘Z undoes it.`)
  }

  return (
    <dialog ref={dialog} className="export-dialog style-check-dialog" aria-labelledby="fit-title" onClose={onClose}>
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="fit-title">Style check</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>×</button>
        </header>

        <section className="fit-refs">
          <p className="lib-heading">Reference icons</p>
          {refs.length ? (
            <ul className="fit-ref-list">
              {refs.map((i) => (
                <li key={i.id}>
                  {art(i)}
                  <small>{i.name}</small>
                  <button className="tile-x" aria-label={`Stop using ${i.name} as a reference`} onClick={() => ed.setReferences(toggleReference(ed.library, i.id) ?? [])}>
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="hint">None yet. Mark 3 or 4 icons you’re happy with, here or in the editor, and Claude matches them first every time it draws.</p>
          )}
        </section>

        {list.length ? (
          <ul className="fit-list">
            {list.map(({ icon, issues, fine }) => {
              const fixes = fixesFor(issues)
              const after = afters.get(icon.id)
              return (
                <li key={icon.id} className={fine ? 'is-fine' : undefined}>
                  <span className="fit-pair">
                    <button className="fit-open" onClick={() => onOpen(icon.id)} title="Open it">
                      {art(icon)}
                    </button>
                    {after && (
                      <>
                        <span aria-hidden="true">→</span>
                        <span title="After Fix">{art(after)}</span>
                      </>
                    )}
                  </span>
                  <div className="fit-body">
                    <b>{icon.name}</b>
                    <Issues issues={issues} />
                  </div>
                  <div className="fit-acts">
                    {fine ? (
                      <button title="Show it in the check again" onClick={() => ed.setFine(icon.id, null)}>
                        Check again
                      </button>
                    ) : (
                      <>
                        {fixes.length > 0 && <button onClick={() => ed.fixToStyle([{ id: icon.id, fields: fixes }])}>Fix</button>}
                        <button className="pv-link" title="Leave it as it is. It comes back only if something new is off." onClick={() => ed.setFine(icon.id, issueKey(issues))}>
                          Fine as is
                        </button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="status">Every icon fits the library’s style.</p>
        )}
        <ReferencePicker ed={ed} />
        {note && <p className="hint" role="status">{note}</p>}
        <footer className="ex-foot">
          <small className="gen-usage">
            {all.length - fineCount > 0 ? `${all.length - fineCount} of ${ed.library.icons.length} don’t fit, worst first; ${fixable.length} can be fixed automatically.` : ''}
            {fineCount > 0 && (
              <>
                {' '}
                <button className="pv-link" onClick={() => setShowFine(!showFine)}>
                  {showFine ? 'Hide' : 'Show'} {fineCount} marked fine
                </button>
              </>
            )}
          </small>
          <span className="ex-gap" />
          <button onClick={() => dialog.current?.close()}>Close</button>
          {fixable.length > 0 && (
            <button className="primary" title="Fix every icon that can be fixed automatically, as one undo step" onClick={fixAll}>
              Fix all {fixable.length}
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}

/** Pick reference icons from the ones that fit, when there are fewer than four. */
function ReferencePicker({ ed }: { ed: Editor }) {
  const refs = ed.library.style?.references ?? []
  const fits = useMemo(() => ed.library.icons.filter((i) => shapesFor(i, i.source).length && !refs.includes(i.id) && !styleFit(i, ed.library).length).slice(0, 24), [ed.library])
  if (refs.length >= 4 || !fits.length) return null
  return (
    <details className="fit-pick">
      <summary>Pick references from icons that fit</summary>
      <ul className="fit-ref-list">
        {fits.map((i) => (
          <li key={i.id}>
            <button className="fit-open" title={`Use ${i.name} as a reference`} onClick={() => ed.setReferences(toggleReference(ed.library, i.id) ?? refs)}>
              <Thumb shapes={shapesFor(i, i.source)} size={i.source} strokeWidth={i.variants[i.source].strokeWidth} px={32} label={i.name} />
            </button>
            <small>{i.name}</small>
          </li>
        ))}
      </ul>
    </details>
  )
}
