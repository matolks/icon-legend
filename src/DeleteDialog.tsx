import { useEffect, useRef, useState } from 'react'
import { databaseReady, deleteIcons, savedIds } from './database'
import type { Icon } from './core/model'
import { Glyph } from './ProofStrip'

type Props = {
  icon: Icon
  onCancel: () => void
  /** Remove the icon from this browser's library. */
  onDeleted: (fromDatabase: boolean) => void
}

/**
 * Asks before deleting an icon. Deleting here can be undone (⌘Z); deleting from the
 * database can't, so that's a separate, unticked choice that only shows when it's stored.
 */
export function DeleteDialog({ icon, onCancel, onDeleted }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [inDb, setInDb] = useState<boolean | null>(databaseReady ? null : false)
  const [unreachable, setUnreachable] = useState(false)
  const [alsoDb, setAlsoDb] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const name = icon.name || 'Untitled'

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  useEffect(() => {
    if (!databaseReady) return
    let done = false
    // Deleting here never waits on the database; if it's slow or offline, say so and move on.
    const timer = setTimeout(() => {
      if (!done) {
        setInDb(false)
        setUnreachable(true)
      }
    }, 4000)
    savedIds([icon.id])
      .then((ids) => setInDb(ids.has(icon.id)))
      .catch(() => {
        setInDb(false)
        setUnreachable(true)
      })
      .finally(() => {
        done = true
        clearTimeout(timer)
      })
    return () => clearTimeout(timer)
  }, [icon.id])

  const confirm = async () => {
    setError(null)
    if (alsoDb) {
      setBusy(true)
      try {
        await deleteIcons([icon.id])
      } catch (e) {
        setBusy(false)
        setError(`Nothing was deleted: ${(e as Error).message}`)
        return
      }
    }
    onDeleted(alsoDb)
  }

  return (
    <dialog
      ref={dialog}
      className="export-dialog delete-dialog"
      aria-labelledby="delete-title"
      onClose={onCancel}
      onClick={(e) => {
        if (e.target === dialog.current && !busy) dialog.current.close()
      }}
    >
      <div className="ex-body">
        <header className="del-head">
          <span className="del-art">
            <Glyph icon={icon} size={icon.source} display={40} />
          </span>
          <div>
            <h2 id="delete-title">Delete “{name}”?</h2>
            <p>It goes from this browser. You can bring it back with ⌘Z until you leave the page.</p>
          </div>
        </header>

        {inDb === null && <p className="status">Checking whether it’s in the database…</p>}
        {unreachable && <p className="status">Couldn’t reach the database, so this only deletes it here.</p>}
        {inDb && (
          <label className="del-db">
            <input type="checkbox" checked={alsoDb} onChange={(e) => setAlsoDb(e.target.checked)} />
            <span>
              <b>Also delete it from the database.</b> This can’t be undone.
            </span>
          </label>
        )}
        {inDb && !alsoDb && <p className="status">Left unticked, the copy in the database stays.</p>}
        {error && <p className="ex-note error">{error}</p>}

        <footer className="ex-foot">
          <span className="ex-gap" />
          <button disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button className="danger" disabled={busy} onClick={confirm}>
            {busy ? 'Deleting…' : alsoDb ? 'Delete everywhere' : 'Delete'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
