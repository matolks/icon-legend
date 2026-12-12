import { useEffect, useRef, useState } from 'react'
import { databaseReady, deleteRemoteLibrary, listLibraries } from './database'
import { DEFAULT_ID } from './libraries'

export type DeleteWhere = 'browser' | 'everywhere'

/** Typing the name to delete from the database ignores case and spaces at the ends. */
export const nameMatches = (typed: string, name: string) => typed.trim().toLowerCase() === name.trim().toLowerCase()

/** Which ways a library can go: from this browser, from everywhere, or both to pick from. */
export function deleteChoices(local: boolean, inDb: boolean): DeleteWhere[] {
  if (local && inDb) return ['browser', 'everywhere']
  if (inDb) return ['everywhere']
  return local ? ['browser'] : []
}

type Props = {
  id: string
  name: string
  /** Icons in this browser's copy, or null when it's only in the database. */
  localCount: number | null
  onCancel: () => void
  /** Called once the database step (if any) is done; the caller removes the browser copy. */
  onDeleted: (where: DeleteWhere) => void
}

/**
 * Asks before deleting a library. A browser copy goes in one step. A library in the database
 * offers "this browser only" (the default) or "everywhere", and everywhere needs the name typed,
 * because it deletes the saved icons for good. My icons can't be deleted.
 */
export function LibraryDelete({ id, name, localCount, onCancel, onDeleted }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [dbCount, setDbCount] = useState<number | null | undefined>(databaseReady ? undefined : null)
  const [where, setWhere] = useState<DeleteWhere>(localCount === null ? 'everywhere' : 'browser')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  useEffect(() => {
    if (!databaseReady) return
    let done = false
    const timer = setTimeout(() => !done && setDbCount(null), 4000)
    listLibraries()
      .then((libs) => setDbCount(libs.find((l) => l.id === id)?.count ?? null))
      .catch(() => setDbCount(null))
      .finally(() => {
        done = true
        clearTimeout(timer)
      })
    return () => clearTimeout(timer)
  }, [id])

  if (id === DEFAULT_ID) return null
  const inDb = dbCount !== undefined && dbCount !== null
  const choices = deleteChoices(localCount !== null, inDb)
  const pick = choices.includes(where) ? where : choices[0]
  const count = pick === 'everywhere' ? Math.max(dbCount ?? 0, localCount ?? 0) : (localCount ?? 0)
  const icons = `${count} ${count === 1 ? 'icon' : 'icons'}`
  const ready = !busy && dbCount !== undefined && !!pick && (pick === 'browser' || nameMatches(typed, name))

  const confirm = async () => {
    setError(null)
    if (pick === 'everywhere') {
      setBusy(true)
      try {
        await deleteRemoteLibrary(id)
      } catch (e) {
        setBusy(false)
        setError(`Nothing was deleted: ${(e as Error).message}`)
        return
      }
    }
    onDeleted(pick)
  }

  return (
    <dialog
      ref={dialog}
      className="export-dialog delete-dialog"
      aria-labelledby="libdel-title"
      onClose={onCancel}
      onClick={(e) => {
        if (e.target === dialog.current && !busy) dialog.current.close()
      }}
    >
      <div className="ex-body libdel">
        <header>
          <h2 id="libdel-title">Delete “{name}”?</h2>
          <p>
            It has {icons}. {pick === 'browser' ? 'Save a library file first if you want a copy.' : 'This can’t be undone.'}
          </p>
        </header>

        {dbCount === undefined && <p className="status">Checking whether it’s in the database…</p>}
        {!choices.length && dbCount === null && <p className="status">Couldn’t reach the database, so nothing can be deleted right now.</p>}
        {choices.length > 1 && (
          <div className="libdel-choices" role="radiogroup" aria-label="Where to delete it">
            <label className={pick === 'browser' ? 'on' : ''}>
              <input type="radio" name="libdel" checked={pick === 'browser'} onChange={() => setWhere('browser')} />
              <span>
                <b>Remove from this browser only</b>
                <small>The database keeps its {dbCount} {dbCount === 1 ? 'icon' : 'icons'}. You can bring it back from the Libraries screen.</small>
              </span>
            </label>
            <label className={pick === 'everywhere' ? 'on danger' : ''}>
              <input type="radio" name="libdel" checked={pick === 'everywhere'} onChange={() => setWhere('everywhere')} />
              <span>
                <b>Delete everywhere (database too)</b>
                <small>Deletes the library and its saved icons from the database for good.</small>
              </span>
            </label>
          </div>
        )}
        {pick === 'everywhere' && (
          <label className="libdel-type">
            <span>
              Type <b>{name}</b> to confirm
            </span>
            <input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ready && confirm()} aria-label="Library name" />
          </label>
        )}
        {error && <p className="ex-note error">{error}</p>}

        <footer className="ex-foot">
          <span className="ex-gap" />
          <button disabled={busy} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button className="danger" disabled={!ready} onClick={confirm}>
            {busy ? 'Deleting…' : pick === 'everywhere' ? 'Delete everywhere' : 'Remove from browser'}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
