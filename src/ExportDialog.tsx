import { useEffect, useRef, useState } from 'react'
import { DEFAULT_ID } from './libraries'
import { databaseProblem, databaseReady, listSaved, saveIcons, statusOf, type DbStatus, type SavedIcon } from './database'
import { isBlank } from './core/export'
import { downloadIcons, downloadIconsPng, save } from './download'
import { themeIconColor } from './core/png'
import { libraryToFile } from './core/libraryFile'
import { Glyph } from './ProofStrip'
import type { Editor } from './store'

const STATUS_LABEL: Record<DbStatus, string> = {
  new: 'Not added',
  saved: 'In database',
  changed: 'Changed',
}

/** A file name from a library name: “My icons” → my-icons. */
const fileStem = (name?: string) => (name ?? 'icon-library').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'icon-library'

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function ExportDialog({ ed, onClose }: { ed: Editor; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const icons = ed.library.icons
  const usable = icons.filter((i) => !isBlank(i))

  const [chosen, setChosen] = useState<Set<string>>(() => new Set(isBlank(ed.icon) ? [] : [ed.icon.id]))
  const [sizeMode, setSizeMode] = useState<'all' | 'current'>('all')
  const [format, setFormat] = useState<'svg' | 'png'>('svg')
  const themeColor = themeIconColor(ed.library.style)
  const [colorKind, setColorKind] = useState<'theme' | 'black' | 'white' | 'custom'>('theme')
  const [custom, setCustom] = useState(/^#[0-9a-f]{6}$/i.test(themeColor) ? themeColor : '#000000')
  const pngColor = { theme: themeColor, black: '#000000', white: '#ffffff', custom }[colorKind]
  const [saved, setSaved] = useState<Map<string, SavedIcon> | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const refresh = () =>
    listSaved(ed.library.id ?? DEFAULT_ID).then((rows) => setSaved(new Map(rows.map((r) => [r.id, r]))))

  useEffect(() => {
    if (!databaseReady) return
    refresh().catch((e: Error) => setNote({ text: `Could not read the database: ${e.message}`, error: true }))
  }, [])

  const picked = usable.filter((i) => chosen.has(i.id))
  const allOn = usable.length > 0 && picked.length === usable.length

  const toggle = (id: string) => {
    const next = new Set(chosen)
    if (!next.delete(id)) next.add(id)
    setChosen(next)
    setNote(null)
  }

  const toggleAll = () => {
    setChosen(new Set(allOn ? [] : usable.map((i) => i.id)))
    setNote(null)
  }

  const download = async () => {
    const only = sizeMode === 'current' ? ed.size : undefined
    if (format === 'png') {
      setBusy(true)
      setNote(null)
      try {
        const count = await downloadIconsPng(picked, only, ed.library.style, ed.library.name, pngColor)
        if (count) setNote({ text: `Downloaded ${plural(count, 'PNG')} at 1x, 2x and 3x in a ZIP, with usage.md.` })
        else setNote({ text: `None of those icons has a ${ed.size} px version.`, error: true })
      } catch (e) {
        setNote({ text: `No PNGs were made: ${(e as Error).message}`, error: true })
      } finally {
        setBusy(false)
      }
      return
    }
    const count = downloadIcons(picked, only, ed.library.style, ed.library.name)
    if (count) setNote({ text: count > 1 ? `Downloaded ${plural(count, 'file')}, with usage.md for which size goes where.` : 'Downloaded 1 file.' })
    else setNote({ text: `None of those icons has a ${ed.size} px version.`, error: true })
  }

  const saveLibraryFile = () => {
    save(`${fileStem(ed.library.name)}-${new Date().toISOString().slice(0, 10)}.json`, libraryToFile(ed.library), 'application/json')
    setNote({ text: `Saved the whole library as one file. Load… on the library page reads it back.` })
  }

  const addToDatabase = async () => {
    setBusy(true)
    setNote(null)
    try {
      await saveIcons(picked, ed.library)
      setNote({ text: `Added ${plural(picked.length, 'icon')} to the database.` })
      await refresh()
    } catch (e) {
      setNote({ text: `Nothing was added: ${(e as Error).message}`, error: true })
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog
      ref={dialog}
      className="export-dialog"
      aria-labelledby="export-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialog.current) dialog.current.close()
      }}
    >
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="export-title">Export or save icons</h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>×</button>
        </header>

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
          <span className="ex-count">{picked.length} of {usable.length} selected</span>
        </label>

        <ul className="ex-list">
          {icons.map((i) => {
            const blank = isBlank(i)
            const status = blank ? null : statusOf(i, saved?.get(i.id), ed.library.style)
            return (
              <li key={i.id}>
                <label className={blank ? 'ex-row blank' : 'ex-row'}>
                  <input type="checkbox" disabled={blank} checked={!blank && chosen.has(i.id)} onChange={() => toggle(i.id)} />
                  <Glyph icon={i} size={i.source} display={24} />
                  <span className="ex-name">{i.name || 'Untitled'}</span>
                  {blank ? (
                    <span className="ex-status">Empty</span>
                  ) : (
                    databaseReady && saved && <span className={`ex-status is-${status}`}>{STATUS_LABEL[status!]}</span>
                  )}
                </label>
              </li>
            )
          })}
        </ul>

        {!databaseReady && (
          <p className="status">
            The database is not connected. {databaseProblem ?? 'The project URL or key is not valid.'} Put them in .env in the project folder (VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, or Supabase's usual names), then stop and restart the dev server.
          </p>
        )}
        <p className={note?.error ? 'ex-note error' : 'ex-note'} role="status" aria-live="polite">{note?.text}</p>

        <footer className="ex-foot">
          <label className="snap">
            <span>Files</span>
            <select value={sizeMode} onChange={(e) => setSizeMode(e.target.value as 'all' | 'current')}>
              <option value="all">All sizes</option>
              <option value="current">{ed.size} px only</option>
            </select>
          </label>
          <label className="snap">
            <span>Format</span>
            <select value={format} onChange={(e) => setFormat(e.target.value as 'svg' | 'png')}>
              <option value="svg">SVG</option>
              <option value="png">PNG (1x, 2x, 3x)</option>
            </select>
          </label>
          {format === 'png' && (
            <label className="snap" title="SVGs follow the text colour. A PNG needs one fixed colour.">
              <span>Colour</span>
              <select value={colorKind} onChange={(e) => setColorKind(e.target.value as typeof colorKind)}>
                <option value="theme">Theme icon colour</option>
                <option value="black">Black</option>
                <option value="white">White</option>
                <option value="custom">Custom</option>
              </select>
              {colorKind === 'custom' && <input type="color" aria-label="Custom colour" value={custom} onChange={(e) => setCustom(e.target.value)} />}
              {colorKind !== 'custom' && <span className="ex-swatch" style={{ background: pngColor }} aria-hidden />}
            </label>
          )}
          <span className="ex-gap" />
          <button title="Every icon, tag colour and style setting in one file, to back up or Load somewhere else" onClick={saveLibraryFile}>
            Library file
          </button>
          <button disabled={!picked.length || !databaseReady || busy} onClick={addToDatabase}>
            {busy ? 'Adding…' : 'Add to database'}
          </button>
          <button className="primary" disabled={!picked.length || busy} onClick={download}>Download</button>
        </footer>
      </div>
    </dialog>
  )
}
