import { useEffect, useRef, useState } from 'react'
import { downloadLibraryFile, downloadLibraryPngs, downloadLibrarySvgs } from './download'
import { readLibrary, type LibEntry } from './libraries'
import type { Library } from './core/model'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** A modal that opens itself and closes on Escape or a click outside. */
function useModal() {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])
  return {
    dialog,
    close: () => dialog.current?.close(),
    onClick: (e: React.MouseEvent) => {
      if (e.target === dialog.current) dialog.current.close()
    },
  }
}

/** Pick libraries and download them as a file to load back, or as SVGs. */
export function ExportLibraries({ entries, onClose }: { entries: LibEntry[]; onClose: () => void }) {
  const { dialog, close, onClick } = useModal()
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(entries.map((e) => e.id)))
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null)
  const picked = entries.filter((e) => chosen.has(e.id))
  const allOn = picked.length === entries.length

  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
    setNote(null)
  }
  const libs = (): Library[] => picked.map((e) => readLibrary(localStorage, e.id))

  const asFile = () => {
    downloadLibraryFile(libs())
    setNote({ text: `Downloaded ${plural(picked.length, 'library')} as one file. Import it here or in another browser.` })
  }
  const asSvgs = () => {
    const n = downloadLibrarySvgs(libs())
    setNote(n ? { text: `Downloaded ${plural(n, 'SVG')} in a ZIP, a folder per library.` } : { text: 'Those libraries have no drawn icons yet.', error: true })
  }

  const asPngs = async () => {
    setNote({ text: 'Making PNGs…' })
    try {
      const n = await downloadLibraryPngs(libs())
      setNote(n ? { text: `Downloaded ${plural(n, 'PNG')} at 1x, 2x and 3x in a ZIP, in each library's theme icon colour.` } : { text: 'Those libraries have no drawn icons yet.', error: true })
    } catch (e) {
      setNote({ text: `No PNGs were made: ${(e as Error).message}`, error: true })
    }
  }

  return (
    <dialog ref={dialog} className="export-dialog" aria-labelledby="libx-title" onClose={onClose} onClick={onClick}>
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="libx-title">Export libraries</h2>
          <button aria-label="Close" className="ex-x" onClick={close}>×</button>
        </header>
        <p className="hint">A library file keeps everything: icons, every size, tags, sizes and themes. SVGs are just the drawings, ready for an app. PNGs come at 1x, 2x and 3x in the theme's icon colour.</p>

        <label className="ex-all">
          <input
            type="checkbox"
            checked={allOn}
            ref={(el) => {
              if (el) el.indeterminate = picked.length > 0 && !allOn
            }}
            onChange={() => setChosen(new Set(allOn ? [] : entries.map((e) => e.id)))}
          />
          <span>Select all</span>
          <span className="ex-count">{picked.length} of {entries.length} selected</span>
        </label>

        <ul className="ex-list">
          {entries.map((e) => (
            <li key={e.id}>
              <label className="ex-row">
                <input type="checkbox" checked={chosen.has(e.id)} onChange={() => toggle(e.id)} />
                <span className="ex-name">{e.name}</span>
                <span className="ex-status">{plural(e.count, 'icon')}</span>
              </label>
            </li>
          ))}
        </ul>

        <p className={note?.error ? 'ex-note error' : 'ex-note'} role="status" aria-live="polite">{note?.text}</p>
        <footer className="ex-foot">
          <span className="ex-gap" />
          <button disabled={!picked.length} onClick={asPngs}>PNGs (.zip)</button>
          <button disabled={!picked.length} onClick={asSvgs}>SVGs (.zip)</button>
          <button className="primary" disabled={!picked.length} onClick={asFile}>Library file</button>
        </footer>
      </div>
    </dialog>
  )
}

/** Some libraries in a file match ones here: keep both, or let the file's copy replace them. */
export function ImportClash({ names, total, onPick, onClose }: { names: string[]; total: number; onPick: (how: 'keep' | 'replace') => void; onClose: () => void }) {
  const { dialog, close, onClick } = useModal()
  const pick = (how: 'keep' | 'replace') => {
    onPick(how)
    close()
  }
  return (
    <dialog ref={dialog} className="export-dialog confirm-dialog" aria-labelledby="clash-title" onClose={onClose} onClick={onClick}>
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="clash-title">You already have {names.length === 1 ? 'this library' : 'these libraries'}</h2>
          <button aria-label="Close" className="ex-x" onClick={close}>×</button>
        </header>
        <p>
          {names.map((n, i) => (
            <span key={n + i}>
              {i ? ', ' : ''}“{n}”
            </span>
          ))}{' '}
          {names.length === 1 ? 'matches' : 'match'} a library here by name or id.
          {total > names.length && ` The other ${plural(total - names.length, 'library')} will be added either way.`}
        </p>
        <p className="hint">Keep both adds the file’s copy beside yours under a new name. Replace swaps yours for the file’s copy, and can’t be undone.</p>
        <footer className="ex-foot">
          <button onClick={close}>Cancel</button>
          <span className="ex-gap" />
          <button className="danger" onClick={() => pick('replace')}>Replace</button>
          <button className="primary" onClick={() => pick('keep')}>Keep both</button>
        </footer>
      </div>
    </dialog>
  )
}
