import { useEffect, useRef, useState } from 'react'
import { parseLibraryFile } from './core/libraryFile'
import { shapesFor, type Library } from './core/model'
import { isBlank } from './core/export'
import type { Editor } from './store'
import { Thumb } from './Thumb'

const PREVIEW = 18

/**
 * Load icons from a library file: drop it or pick it, see what's in it and what's already
 * here, then load. Icons with the same id are replaced unless you say otherwise. One undo step.
 */
export function LoadDialog({ ed, onClose, onDone }: { ed: Editor; onClose: () => void; onDone: (note: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [file, setFile] = useState<{ name: string; lib: Library } | null>(null)
  const [error, setError] = useState('')
  const [over, setOver] = useState(false)
  const [replace, setReplace] = useState(true)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const read = async (f: File | undefined) => {
    if (!f) return
    try {
      setFile({ name: f.name, lib: parseLibraryFile(await f.text()) })
      setError('')
    } catch (e) {
      setFile(null)
      setError(`${f.name}: ${(e as Error).message}`)
    }
  }

  const have = new Set(ed.library.icons.map((i) => i.id))
  const icons = file?.lib.icons.filter((i) => !isBlank(i)) ?? []
  const same = icons.filter((i) => have.has(i.id)).length
  const fresh = icons.length - same
  const loads = fresh + (replace ? same : 0)

  const load = () => {
    if (!file) return
    const { added, replaced } = ed.importLibrary(file.lib, replace)
    onDone(added || replaced ? `Loaded ${added} new${replaced ? `, replaced ${replaced}` : ''}. ⌘Z undoes it.` : 'Nothing new to load.')
    dialog.current?.close()
  }

  return (
    <dialog ref={dialog} className="export-dialog load-dialog" aria-labelledby="load-title" onClose={onClose}>
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="load-title">Load a library file</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>
            ×
          </button>
        </header>
        <p className="gen-lead">Bring icons in from a file saved with Export › Library file, on this machine or another.</p>
        <label
          className={`gen-drop load-drop${over ? ' over' : ''}${file ? ' has' : ''}`}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            read(e.dataTransfer.files[0])
          }}
        >
          <input type="file" accept="application/json,.json" hidden onChange={(e) => {
            read(e.target.files?.[0])
            e.target.value = ''
          }} />
          {file ? (
            <>
              <b>{file.name}</b>
              <small>
                {file.lib.name ? `${file.lib.name}, ` : ''}
                {icons.length} {icons.length === 1 ? 'icon' : 'icons'}. Drop another to swap.
              </small>
            </>
          ) : (
            <>
              <b>Drop a library file here</b>
              <small>or click to choose one (.json)</small>
            </>
          )}
        </label>
        {error && <p className="ex-note error">{error}</p>}
        {file && (
          <>
            <ul className="load-preview" aria-label="Icons in the file">
              {icons.slice(0, PREVIEW).map((i) => (
                <li key={i.id} className={have.has(i.id) ? 'here' : undefined} title={have.has(i.id) ? `${i.name} is already here` : i.name}>
                  <Thumb shapes={shapesFor(i, i.source)} size={i.source} strokeWidth={i.variants[i.source].strokeWidth} px={28} label={i.name} />
                </li>
              ))}
              {icons.length > PREVIEW && <li className="load-more">+{icons.length - PREVIEW}</li>}
            </ul>
            <div className="fit-stats">
              <span>
                <b>{fresh}</b> new
              </span>
              <span>
                <b>{same}</b> already here
              </span>
            </div>
            {same > 0 && (
              <label className="gen-check">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                <span>Replace the {same} already here with the file's version</span>
              </label>
            )}
          </>
        )}
        <footer className="ex-foot">
          <span className="ex-gap" />
          <button onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="primary" disabled={!loads} onClick={load}>
            {file ? (loads ? `Load ${loads}` : 'Nothing new') : 'Load'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
