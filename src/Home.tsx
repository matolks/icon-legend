import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { DEFAULT_ID } from './libraries'
import { databaseReady, listSaved, saveIcons, statusOf, type SavedIcon } from './database'
import { TagHelp } from './TagHelp'
import { RefineManyDialog } from './RefineManyDialog'
import { GenerateDialog } from './GenerateDialog'
import { StyleCheck } from './StyleFit'
import { LoadDialog } from './LoadDialog'
import { outliers } from './core/fit'
import { grouped } from './core/repeats'
import { STARTER_KEY } from './core/starters'
import { isBlank, svgsFor } from './core/export'
import { onTagColor, sizesOf, tagColor, TAG_COLORS, type Icon, type LibraryStyle } from './core/model'
import { LibraryMenu, type LibraryControls } from './LibraryMenu'
import { Glyph } from './ProofStrip'
import type { Editor } from './store'

type Props = { ed: Editor; libraries: LibraryControls; onOpen: (id: string) => void; onNew: () => void; onDelete: (id: string) => void; dbVersion: number; iconMenu?: (icon: Icon) => ReactNode }

/** The bytes the exported SVGs of every size take up together. */
export function fileBytes(icon: Icon, style?: LibraryStyle): number {
  const enc = new TextEncoder()
  return Object.values(svgsFor(icon, style)).reduce((n, svg) => n + enc.encode(svg).length, 0)
}

/** 812 B, 1.4 KB, 2.1 MB. */
export function fmtBytes(n: number): string {
  if (n < 1000) return `${n} B`
  if (n < 1000 * 1000) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

type Sort = 'newest' | 'name' | 'big' | 'small'
const SORTS: { id: Sort; label: string; title: string }[] = [
  { id: 'newest', label: 'Newest', title: 'Newest first' },
  { id: 'name', label: 'A–Z', title: 'By name' },
  { id: 'big', label: 'Largest', title: 'Biggest file first' },
  { id: 'small', label: 'Smallest', title: 'Smallest file first' },
]

/** A row of text buttons, one picked: for settings with only a few values. */
function TextPick<T extends string>({ label, value, set, options }: { label: string; value: T; set: (v: T) => void; options: { id: T; label: string; title: string }[] }) {
  return (
    <span className="textpick" role="radiogroup" aria-label={label}>
      <span className="textpick-label">{label}</span>
      {options.map((o) => (
        <button key={o.id} role="radio" aria-checked={value === o.id} className={value === o.id ? 'on' : ''} title={o.title} onClick={() => set(o.id)}>
          {o.label}
        </button>
      ))}
    </span>
  )
}

/** Every icon in the library at a glance, filterable by tag and file size. Clicking one opens it. */
export function Home({ ed, libraries, onOpen, onNew, onDelete, dbVersion, iconMenu }: Props) {
  const [query, setQuery] = useState('')
  const [tags, setTags] = useState<string[]>([])
  // With several tags picked: show icons that have every one of them, or any of them.
  const [match, setMatch] = useState<'all' | 'any'>('any')
  const [sort, setSort] = useState<Sort>('newest')
  // Tagging: while a tag is being handed out, clicking a card adds it or takes it off.
  const [tagging, setTagging] = useState<string | null>(null)
  const [naming, setNaming] = useState(false)
  const [draft, setDraft] = useState('')
  const nameRef = useRef<HTMLInputElement>(null)
  // The name of the tag being handed out, as typed in the bar; renames it on Enter or leaving the field.
  const [renaming, setRenaming] = useState('')
  useEffect(() => setRenaming(tagging ?? ''), [tagging])
  const colors = ed.library.tagColors
  // The tag editor stays open while you click cards to tag them; Escape or a click anywhere else closes it.
  useEffect(() => {
    if (!tagging) return
    const onClick = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.('.tag-pop, .chip-edit, .home-card')) setTagging(null)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setTagging(null)
    document.addEventListener('click', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [tagging])

  // What's in the database, so stored icons can be marked. Re-read after saves and deletes.
  const [saved, setSaved] = useState<Map<string, SavedIcon> | null>(null)
  const [reread, setReread] = useState(0)
  const [saving, setSaving] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [refining, setRefining] = useState(false)
  const [checking, setChecking] = useState(false)
  const [starter, setStarter] = useState<string[] | undefined>()
  // Names picked under "Build library" arrive here once the new library opens.
  useEffect(() => {
    const raw = sessionStorage.getItem(STARTER_KEY)
    if (!raw) return
    try {
      const { id, names } = JSON.parse(raw) as { id: string; names: string[] }
      if (id !== ed.library.id) return
      sessionStorage.removeItem(STARTER_KEY)
      setStarter(names)
      setGenerating(true)
    } catch {
      sessionStorage.removeItem(STARTER_KEY)
    }
  }, [])
  useEffect(() => {
    if (!databaseReady) return
    let live = true
    listSaved(ed.library.id ?? DEFAULT_ID)
      .then((rows) => live && setSaved(new Map(rows.map((r) => [r.id, r]))))
      .catch(() => live && setSaved(null))
    return () => {
      live = false
    }
  }, [dbVersion, reread])

  useEffect(() => {
    if (naming) nameRef.current?.focus()
  }, [naming])

  const all = ed.library.icons
  const changed = saved ? all.filter((i) => saved.has(i.id) && statusOf(i, saved.get(i.id), ed.library.style) === 'changed') : []
  // Icons whose last sync failed, with why: shown as a red dot on their tile.
  const [failed, setFailed] = useState<Map<string, string>>(new Map())
  // Icons with something drawn that the database doesn't have yet.
  const missing = saved ? all.filter((i) => !saved.has(i.id) && !isBlank(i)) : []
  // A short note after a save, so the click has an answer.
  const [savedNote, setSavedNote] = useState('')
  useEffect(() => {
    if (!savedNote) return
    const t = setTimeout(() => setSavedNote(''), 2600)
    return () => clearTimeout(t)
  }, [savedNote])
  const store = async (list: Icon[]) => {
    setSaving(true)
    try {
      await saveIcons(list, ed.library)
      setFileNote('')
      setFailed(new Map())
      setSavedNote(`Saved ${list.length} to database`)
      setReread((n) => n + 1)
    } catch (e) {
      const why = (e as Error).message
      setFileNote(`Couldn’t save: ${why}`)
      setFailed(new Map(list.map((i) => [i.id, why])))
    } finally {
      setSaving(false)
    }
  }
  const saveChanged = () => store(changed)
  const bytes = useMemo(() => new Map(all.map((i) => [i.id, fileBytes(i, ed.library.style)])), [all, ed.library.style])
  const libraryBytes = useMemo(() => [...bytes.values()].reduce((a, b) => a + b, 0), [bytes])
  /** Each tag with how many icons have it and how big they are together. */
  const allTags = useMemo(() => {
    const count = new Map<string, [number, number]>()
    for (const i of all)
      for (const t of i.tags ?? []) {
        const [n, b] = count.get(t) ?? [0, 0]
        count.set(t, [n + 1, b + (bytes.get(i.id) ?? 0)])
      }
    return [...count].map(([t, [n, b]]) => [t, n, b] as [string, number, number]).sort((a, b) => a[0].localeCompare(b[0]))
  }, [all, bytes])
  // A tag that was just made has no icons yet, but should still show while you hand it out.
  const tagList: [string, number, number][] = tagging && !allTags.some(([t]) => t === tagging) ? [...allTags, [tagging, 0, 0]] : allTags
  // A filter on a tag that no icon has any more lets go of it.
  const taggingCount = tagList.find(([t]) => t === tagging)?.[1] ?? 0
  const activeTags = tags.filter((t) => tagList.some(([x]) => x === t))

  const q = query.trim().toLowerCase()
  const icons = all
    .filter((i) => !q || (i.name || 'untitled').toLowerCase().includes(q) || (i.tags ?? []).some((t) => t.toLowerCase().includes(q)))
    .filter((i) => !activeTags.length || (match === 'all' ? activeTags.every((t) => i.tags?.includes(t)) : activeTags.some((t) => i.tags?.includes(t))))
  if (sort === 'name') icons.sort((a, b) => (a.name || 'Untitled').localeCompare(b.name || 'Untitled', undefined, { numeric: true }))
  if (sort === 'big') icons.sort((a, b) => (bytes.get(b.id) ?? 0) - (bytes.get(a.id) ?? 0))
  if (sort === 'small') icons.sort((a, b) => (bytes.get(a.id) ?? 0) - (bytes.get(b.id) ?? 0))
  const filtered = !!(q || activeTags.length)
  // Variations sit right after their original.
  const shown = grouped(icons, ed.library)
  const totalBytes = icons.reduce((n, i) => n + (bytes.get(i.id) ?? 0), 0)

  /** Clicking a tag turns it on or off, so several can be picked. Alt-click shows only that one. */
  const pickTag = (t: string | null, only: boolean) => {
    if (t === null) return setTags([])
    if (only) return setTags([t])
    setTags(activeTags.includes(t) ? activeTags.filter((x) => x !== t) : [...activeTags, t])
  }

  const makeTag = () => {
    const t = draft.trim()
    setNaming(false)
    setDraft('')
    if (t) setTagging(t)
  }

  const renameTagging = () => {
    const to = renaming.trim()
    if (!tagging || !to || to === tagging) return setRenaming(tagging ?? '')
    ed.renameTag(tagging, to)
    setTags((now) => [...new Set(now.map((t) => (t === tagging ? to : t)))])
    setTagging(to)
  }

  // Moving the library: a file out, a file in. Browsers keep saved work per address, so this is
  // how it follows the app to a new port or another machine.
  const [loading, setLoading] = useState(false)
  const [fileNote, setFileNote] = useState('')
  // How many icons the style check would show, on its button.
  const off = useMemo(() => outliers(ed.library).length, [ed.library])

  const toggleOn = (id: string, t: string) => ed.setTags([id], (now) => (now.includes(t) ? now.filter((x) => x !== t) : [...now, t]))

  return (
    <main className={tagging ? 'home tagging' : 'home'}>
      {checking && <StyleCheck ed={ed} onOpen={onOpen} onClose={() => setChecking(false)} />}
      {loading && <LoadDialog ed={ed} onClose={() => setLoading(false)} onDone={setFileNote} />}
      {refining && <RefineManyDialog ed={ed} onClose={() => setRefining(false)} />}
      {generating && (
        <GenerateDialog
          ed={ed}
          initialNames={starter}
          onClose={() => {
            setGenerating(false)
            setStarter(undefined)
          }}
        />
      )}
      <div className="home-head">
        <h1>
          <LibraryMenu ed={ed} libraries={libraries} /> <span>{filtered ? `${icons.length} of ${all.length}` : all.length}</span>
          <span className="home-size" title="Every icon's exported SVGs, all sizes together">{fmtBytes(libraryBytes)} in all</span>
        </h1>
        <div className="search-wrap">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
            <circle cx="7" cy="7" r="4.5" />
            <path d="M10.5 10.5l3 3" />
          </svg>
          <input
            className="search"
            type="search"
            placeholder="Search names and tags"
            aria-label="Search icons by name or tag"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
          />
          {query && (
            <button className="search-x" aria-label="Clear search" onClick={() => setQuery('')}>
              ×
            </button>
          )}
        </div>
        <div className="home-file">
          {fileNote && <span className="home-file-note" role="status">{fileNote}</span>}
          {changed.length > 0 ? (
            <span className="db-quiet changed" role="status">
              {changed.length} not synced
              <button className="db-ghost" disabled={saving} title={`Save the ${changed.length} icons changed since they were stored, tags included`} onClick={saveChanged}>
                {saving ? 'Syncing…' : 'Sync'}
              </button>
            </span>
          ) : missing.length > 0 ? (
            <span className="db-quiet" role="status">
              {missing.length} not in database
              <button className="db-ghost" disabled={saving} title={`Add the ${missing.length} icons the database doesn’t have yet`} onClick={() => store(missing)}>
                {saving ? 'Adding…' : 'Add'}
              </button>
            </span>
          ) : (
            saved &&
            all.length > 0 && (
              <span className={savedNote ? 'db-quiet saved just' : 'db-quiet saved'} role="status" title="Every icon here matches the database">
                {savedNote || 'All in database'}
              </span>
            )
          )}
          <button title="Load icons from a library file" onClick={() => setLoading(true)}>
            Load file…
          </button>
          <button title="What doesn't match the library's style, and the icons Claude matches" onClick={() => setChecking(true)}>
            Style check{off > 0 && <span className="count-pill">{off}</span>}
          </button>
          <button title="Refine several icons together, so they come back matching each other" disabled={!all.length} onClick={() => setRefining(true)}>
            Refine several…
          </button>
          <button className="primary" title="Pick names from starter sets or type your own. Claude draws them in this library's style." onClick={() => setGenerating(true)}>
            Add icons…
          </button>
        </div>
      </div>

      <div className="home-filters">
        <div className="chips" role="group" aria-label="Filter by tag. Click several tags to combine them; Alt-click shows only one.">
          <button className={activeTags.length ? 'chip' : 'chip on'} aria-pressed={!activeTags.length} onClick={() => pickTag(null, false)}>
            All <small>{all.length} · {fmtBytes(libraryBytes)}</small>
          </button>
          {tagList.map(([t, n, b]) => (
            <span
              key={t}
              className={['chip-wrap tag', activeTags.includes(t) && 'on', tagging === t && 'tagging'].filter(Boolean).join(' ')}
              style={{ '--tag': tagColor(t, colors), '--on-tag': onTagColor(tagColor(t, colors)) } as CSSProperties}
            >
              <button
                className={activeTags.includes(t) ? 'chip on' : 'chip'}
                aria-pressed={activeTags.includes(t)}
                title="Click to add or remove this tag from the filter. Alt-click shows only this tag."
                onClick={(e) => pickTag(t, e.altKey)}
              >
                {t} <small>{n} · {fmtBytes(b)}</small>
              </button>
              <button
                className="chip-edit"
                title={`Edit “${t}”: rename it, change its colour, or click icons to add or remove it`}
                aria-label={`Edit tag ${t}`}
                onClick={() => setTagging(tagging === t ? null : t)}
              >
                <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M10.5 2.5l3 3L6 13H3v-3z" />
                </svg>
              </button>
            </span>
          ))}
          {naming ? (
            <input
              ref={nameRef}
              className="chip-input"
              placeholder="Tag name"
              aria-label="New tag name"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') makeTag()
                if (e.key === 'Escape') {
                  setNaming(false)
                  setDraft('')
                }
              }}
              onBlur={makeTag}
            />
          ) : (
            <button className="chip add" onClick={() => setNaming(true)} title="Make a tag, then click the icons that belong to it">
              + New tag
            </button>
          )}
        </div>
        <div className="home-sel">
          {activeTags.length > 1 && (
            <TextPick
              label="Match"
              value={match}
              set={setMatch}
              options={[
                { id: 'any', label: 'Any tag', title: 'Icons with at least one of the picked tags' },
                { id: 'all', label: 'All tags', title: 'Only icons that have every picked tag' },
              ]}
            />
          )}
          <TextPick label="Sort" value={sort} set={setSort} options={SORTS} />
        </div>
      </div>
      <TagHelp ed={ed} shown={icons} />

      {tagging && (
        <div className="tag-pop" role="dialog" aria-label={`Edit tag ${tagging}`}>
          <div className="tag-pop-row">
            <span className="tag-dot big" style={{ background: tagColor(tagging, colors) }} aria-hidden="true" />
            <input
              className="tag-rename"
              aria-label="Tag name"
              title="Rename the tag on every icon that has it"
              value={renaming}
              onChange={(e) => setRenaming(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') e.currentTarget.blur()
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  setRenaming(tagging)
                  requestAnimationFrame(() => (e.target as HTMLInputElement).blur())
                }
              }}
              onBlur={renameTagging}
            />
          </div>
          <div className="tag-swatches" role="radiogroup" aria-label="Tag colour">
            {TAG_COLORS.map((c) => (
              <button
                key={c}
                role="radio"
                aria-checked={tagColor(tagging, colors) === c}
                aria-label={`Colour ${c}`}
                className="tag-swatch"
                style={{ background: c }}
                onClick={() => ed.setTagColor(tagging, c)}
              />
            ))}
          </div>
          <p className="tag-pop-hint">
            <b>{taggingCount}</b> {taggingCount === 1 ? 'icon' : 'icons'}. Click icons below to add or remove this tag.
          </p>
          <div className="tag-pop-actions">
            <button
              className="tag-pop-delete"
              title="Take this tag off every icon"
              onClick={() => {
                ed.setTags(all.map((i) => i.id), (now) => now.filter((x) => x !== tagging))
                setTags(activeTags.filter((x) => x !== tagging))
                setTagging(null)
              }}
            >
              Delete
            </button>
            <button title="Add the tag to every icon shown" disabled={!icons.length} onClick={() => ed.setTags(icons.map((i) => i.id), (now) => [...now, tagging])}>
              Tag all shown
            </button>
            <button className="primary" onClick={() => setTagging(null)}>
              Done
            </button>
          </div>
        </div>
      )}

      <ul className="home-grid">
        {!filtered && !tagging && (
          <li>
            <button className="home-card home-new" onClick={onNew}>
              <span className="home-art" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
              <span className="home-name">New icon</span>
            </button>
          </li>
        )}
        {shown.map((i) => {
          const blank = isBlank(i)
          const stored = saved?.get(i.id)
          const db = stored ? statusOf(i, stored, ed.library.style) : null
          const has = !!tagging && !!i.tags?.includes(tagging)
          const cls = [
            i.id === ed.icon.id && !tagging ? 'current' : '',
            has ? 'ticked' : '',
            i.variantOf && all.some((x) => x.id === i.variantOf) ? 'variant' : '',
          ]
            .filter(Boolean)
            .join(' ')
          const sizes = sizesOf(i)
          return (
            <li key={i.id} className={cls || undefined}>
              <button
                className="home-card"
                aria-pressed={tagging ? has : undefined}
                onClick={() => (tagging ? toggleOn(i.id, tagging) : onOpen(i.id))}
              >
                {tagging && <span className={has ? 'tick on' : 'tick'} aria-hidden="true">{has ? '✓' : ''}</span>}
                {tagging ? null : failed.has(i.id) ? (
                  <span className="db-mark error" title={`Couldn’t save to the database: ${failed.get(i.id)}`} aria-label="Not saved to the database" />
                ) : (
                  db === 'changed' && <span className="db-mark" title="Changed since it was saved to the database. Sync saves it." aria-label="Not synced" />
                )}
                <span className="home-art">
                  {blank ? <span className="home-blank">Empty</span> : <Glyph icon={i} size={i.source} display={48} />}
                </span>
                <span className="home-name">{i.name || 'Untitled'}</span>
                {!!i.tags?.length && (
                  <span className="home-dots" title={i.tags.join(', ')}>
                    {i.tags.slice(0, 5).map((t) => (
                      <span key={t} style={{ background: tagColor(t, colors) }} />
                    ))}
                    {i.tags.length > 5 && <small>+{i.tags.length - 5}</small>}
                  </span>
                )}
                <span className="home-meta">
                  <span title="Drawn sizes">{sizes.join(' · ')} px</span>
                  <span className="home-kb" title="The exported SVGs, every size together">{fmtBytes(bytes.get(i.id) ?? 0)}</span>
                </span>
              </button>
              {!tagging &&
                (iconMenu ? (
                  iconMenu(i)
                ) : (
                  <button className="home-x" aria-label={`Delete ${i.name || 'Untitled'}`} onClick={() => onDelete(i.id)}>
                    ×
                  </button>
                ))}
            </li>
          )
        })}
      </ul>
      {filtered && !icons.length && <p className="home-none">No icons match. <button className="pv-link" onClick={() => { setQuery(''); setTags([]) }}>Clear filters</button></p>}
      {icons.length > 0 && <p className="home-total">{icons.length} {icons.length === 1 ? 'icon' : 'icons'} · {fmtBytes(totalBytes)} of SVG</p>}
    </main>
  )
}
