import { useMemo, useState, type ReactNode } from 'react'
import { isBlank } from './core/export'
import type { Icon } from './core/model'
import { Glyph } from './ProofStrip'
import { newThemeId, ROLE_LABEL, ROLE_USE, SIZE_ROLES, starterTheme, themesOf, type Mode, type SizeRole, type Theme } from './core/theme'
import { colorOf, COLOR_LABEL, COLOR_TYPES, drawingFor, lookOf, problemsAt, scaling, scalingNote, varsOf, type ColorKey } from './previewTheme'
import { SCENES } from './previewScenes'
import { SECTIONS, Surf, type P, type Surface } from './previewSpots'
import type { Editor } from './store'
import { copyThemeTo, readIndex } from './libraries'
import { ThemeDialog } from './ThemeDialog'

/* ---------- The page: one row per icon, one column per place in the rules ---------- */

const ZOOMS = [1, 2, 3]

type Col = {
  key: string
  group: string
  rule: string
  short: string
  name: string
  spec: string
  c: ColorKey
  role: SizeRole
  on: Surface
  render: (p: P) => ReactNode
  /** First column of a section, so it gets a divider. */
  divider?: boolean
}

const ALL_COLS: Col[] = SECTIONS.flatMap((s) => s.spots.map((x) => ({ ...x, key: `${s.title}/${x.rule}/${x.name}`, group: s.title })))

/** Biggest icon on the left, smallest on the right; places the same size keep the rules' order. */
const colsFor = (t: Theme) =>
  ALL_COLS.map((c, i) => ({ c, i }))
    .sort((a, b) => t.sizes[b.c.role] - t.sizes[a.c.role] || a.i - b.i)
    .map(({ c }) => c)

type Editing = { theme: Theme; title: string; importing?: boolean }

type View = 'scenes' | 'set' | 'audit'
const VIEWS: { id: View; label: string; title: string }[] = [
  { id: 'scenes', label: 'Scenes', title: 'One icon in a few real places, light and dark' },
  { id: 'set', label: 'Set check', title: '2 to 6 icons side by side at every size' },
  { id: 'audit', label: 'Audit', title: 'Every icon in every place' },
]
const SET_MAX = 6




/** `onOpen` opens an icon in the editor, at a drawing size when one is given. */
/** Copy the theme shown to another library in this browser. */
function CopyTheme({ theme, from }: { theme: Theme; from: Editor['library'] }) {
  const [note, setNote] = useState('')
  const others = typeof localStorage === 'undefined' ? [] : readIndex(localStorage).libs.filter((l) => l.id !== from.id)
  if (!others.length) return null
  return (
    <>
      <select
        className="pv-copy"
        value=""
        aria-label="Copy theme to another library"
        title="Copy this theme to another library"
        onChange={(e) => {
          const to = others.find((l) => l.id === e.target.value)
          if (!to) return
          const name = copyThemeTo(localStorage, to.id, theme, from.name || 'this library')
          setNote(`Copied to ${to.name} as ${name}.`)
        }}
      >
        <option value="">Copy to…</option>
        {others.map((l) => (
          <option key={l.id} value={l.id}>
            {l.name}
          </option>
        ))}
      </select>
      {note && <small className="pv-copied" role="status">{note}</small>}
    </>
  )
}

export function Preview({ ed, onOpen }: { ed: Editor; onOpen: (id: string, size?: number) => void }) {
  const [view, setView] = useState<View>('scenes')
  const [problemsOnly, setProblemsOnly] = useState(false)
  const [bySize, setBySize] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [themeId, setThemeId] = useState('')
  const [mode, setMode] = useState<Mode>('light')
  const [editing, setEditing] = useState<Editing | null>(null)
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [hiddenSections, setHiddenSections] = useState<Set<string>>(() => new Set())
  const [which, setWhich] = useState<'all' | 'current'>('all')
  const [query, setQuery] = useState('')
  const [zoom, setZoom] = useState(1)
  const [frames, setFrames] = useState(false)

  const style = ed.library.style
  const own = style?.themes ?? []
  const themes = themesOf(style)
  const theme = themes.find((t) => t.id === themeId) ?? themes[0]
  const look = lookOf(theme, mode)
  const saveTheme = (t: Theme) => {
    // The starter isn't stored until it's changed; saving it makes it the library's own.
    const saved = t.id === 'starter' ? { ...t, id: newThemeId() } : t
    ed.setThemes(own.some((x) => x.id === saved.id) ? own.map((x) => (x.id === saved.id ? saved : x)) : [...own, saved])
    setThemeId(saved.id)
  }
  const fresh = (name: string) => starterTheme(style, name)
  const shownKeys = new Set(COLOR_TYPES.filter((c) => !hidden.has(c.id)).flatMap((c) => c.keys))

  const q = query.trim().toLowerCase()
  const drawn = useMemo(() => ed.library.icons.filter((i) => !isBlank(i)), [ed.library.icons])
  const listed = (which === 'current' ? [ed.icon] : ed.library.icons).filter((i) => !isBlank(i) && (!q || (i.name || 'untitled').toLowerCase().includes(q)))

  const cols = colsFor(theme).filter((c) => !hiddenSections.has(c.group) && shownKeys.has(c.c))
  /** The sizes in use, biggest first, each with the places that use it. */
  const roles = SIZE_ROLES.map((r) => ({ role: r, px: theme.sizes[r], places: cols.filter((c) => c.role === r).map((c) => c.name) }))
    .filter((r) => r.places.length)
    .sort((a, b) => b.px - a.px)
  const pxShown = bySize ? roles.map((r) => r.px) : cols.map((c) => theme.sizes[c.role])
  // Problems are worked out once per icon and size, then shared by every cell at that size.
  const problems = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const i of listed) for (const px of new Set(pxShown)) m.set(`${i.id}@${px}`, problemsAt(i, px))
    return m
  }, [ed.library.icons, ed.icon, which, q, pxShown.join()]) // listed comes from these
  const problemAt = (i: Icon, px: number) => problems.get(`${i.id}@${px}`) ?? []
  const icons = problemsOnly ? listed.filter((i) => pxShown.some((px) => problemAt(i, px).length)) : listed

  // The set check: the icons picked, or the open one and the next few to start with.
  const setIcons = (picked.length ? picked.map((id) => drawn.find((i) => i.id === id)).filter((i): i is Icon => !!i) : [ed.icon, ...drawn.filter((i) => i.id !== ed.icon.id)].filter((i) => !isBlank(i)).slice(0, 4))
  const togglePick = (id: string) => {
    const now = setIcons.map((i) => i.id)
    setPicked(now.includes(id) ? now.filter((x) => x !== id) : now.length >= SET_MAX ? now : [...now, id])
  }
  const sceneIcon = isBlank(ed.icon) ? drawn[0] : ed.icon
  const openAt = (i: Icon, px: number) => onOpen(i.id, drawingFor(i, px))

  const flip = (set: Set<string>, id: string) => {
    const next = new Set(set)
    if (!next.delete(id)) next.add(id)
    return next
  }

  const toggleColor = (id: string, solo: boolean) =>
    setHidden(solo ? new Set(COLOR_TYPES.map((c) => c.id).filter((x) => x !== id)) : flip(hidden, id))

  const vars = varsOf(look)

  const stageClass = ['pv-stage', look.dark ? 'dark' : 'light', frames && 'show-frames'].filter(Boolean).join(' ')

  return (
    <div className="preview">
      <div className="pv-controls" role="toolbar" aria-label="Preview options">
        <div className="pv-bar">
          <div className="seg" role="radiogroup" aria-label="Preview">
            {VIEWS.map((v) => (
              <button key={v.id} role="radio" aria-checked={view === v.id} className={view === v.id ? 'on' : ''} title={v.title} onClick={() => setView(v.id)}>
                {v.label}
              </button>
            ))}
          </div>
          <div className="pv-theme" role="group" aria-label="Theme">
            <i className="dot" style={{ background: look.accent }} />
            {themes.length > 1 ? (
              <select value={theme.id} onChange={(e) => setThemeId(e.target.value)} aria-label="Theme">
                {themes.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="pv-theme-name">{theme.name}</span>
            )}
            <button className="pv-link" onClick={() => setEditing({ theme, title: `Edit ${theme.name}` })}>Edit</button>
            {own.length > 0 && (
              <button className="pv-link" onClick={() => setEditing({ theme: { ...theme, id: newThemeId(), name: `${theme.name} copy` }, title: 'Duplicate and tweak' })}>Duplicate and tweak</button>
            )}
            {own.some((t) => t.id === theme.id) && (
              <button className="pv-link" title="⌘Z brings it back" onClick={() => { ed.setThemes(own.filter((t) => t.id !== theme.id)); setThemeId('') }}>Delete</button>
            )}
            <button className="pv-link" onClick={() => setEditing({ theme: fresh(`Theme ${own.length + 1}`), title: 'New theme' })}>New</button>
            <button className="pv-link" onClick={() => setEditing({ theme: fresh('Imported'), title: 'Import a theme', importing: true })}>Import</button>
            <CopyTheme theme={theme} from={ed.library} />
          </div>
          {view !== 'scenes' && <div className="seg" role="radiogroup" aria-label="Light or dark">
            {(['light', 'dark'] as Mode[]).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
                {m === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>}
          {view === 'audit' && <div className="seg" role="radiogroup" aria-label="Icons">
            <button role="radio" aria-checked={which === 'all'} className={which === 'all' ? 'on' : ''} onClick={() => setWhich('all')}>
              All icons
            </button>
            <button role="radio" aria-checked={which === 'current'} className={which === 'current' ? 'on' : ''} onClick={() => setWhich('current')}>
              {ed.icon.name || 'This icon'}
            </button>
          </div>}
          {view === 'audit' && which === 'all' && <input className="search" type="search" placeholder="Find an icon" aria-label="Find an icon" value={query} onChange={(e) => setQuery(e.target.value)} />}
          <span className="ex-gap" />
          <label className="snap" title="Outline each icon's frame">
            <input type="checkbox" checked={frames} onChange={(e) => setFrames(e.target.checked)} />
            <span>Frames</span>
          </label>
          <div className="seg" role="radiogroup" aria-label="Scale">
            {ZOOMS.map((z) => (
              <button key={z} role="radio" aria-checked={z === zoom} className={z === zoom ? 'on' : ''} onClick={() => setZoom(z)}>
                {z}×
              </button>
            ))}
          </div>
        </div>

        {view === 'audit' && <div className="pv-bar">
          <label className="snap" title="Show only icons and cells that are stretched or fail a guide check">
            <input type="checkbox" checked={problemsOnly} onChange={(e) => setProblemsOnly(e.target.checked)} />
            <span>Only problems</span>
          </label>
          <label className="snap" title="One column per size instead of one per place">
            <input type="checkbox" checked={bySize} onChange={(e) => setBySize(e.target.checked)} />
            <span>One column per size</span>
          </label>
          <span className="pv-bar-label">Colours</span>
          <div className="pv-chips" role="group" aria-label="Icon colours. Alt-click shows only that colour.">
            {COLOR_TYPES.map((c) => (
              <button
                key={c.id}
                aria-pressed={!hidden.has(c.id)}
                className={hidden.has(c.id) ? 'pv-chipbtn' : 'pv-chipbtn on'}
                title="Alt-click to show only this colour"
                onClick={(e) => toggleColor(c.id, e.altKey)}
              >
                <i className="dot" style={{ background: colorOf(c.swatch, look), boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.25)' }} />
                {c.label}
              </button>
            ))}
            {hidden.size > 0 && (
              <button className="pv-link" onClick={() => setHidden(new Set())}>All</button>
            )}
          </div>
          <span className="pv-bar-label">Controls</span>
          <div className="pv-chips" role="group" aria-label="Control groups">
            {SECTIONS.map((s) => (
              <button
                key={s.title}
                aria-pressed={!hiddenSections.has(s.title)}
                className={hiddenSections.has(s.title) ? 'pv-chipbtn' : 'pv-chipbtn on'}
                onClick={() => setHiddenSections(flip(hiddenSections, s.title))}
              >
                {s.title}
              </button>
            ))}
          </div>
        </div>}
      </div>

      {!own.length && (
        <p className="pv-starter">
          This is a plain starter theme. Make one in your own colours, sizes and font, or import your CSS variables, to see the icons in your UI.
          <button className="primary" onClick={() => setEditing({ theme: fresh('My theme'), title: 'New theme' })}>Create theme</button>
        </p>
      )}

      {view === 'scenes' ? (
        <div className="pv-scenes">
          {!sceneIcon ? (
            <p className="pv-empty">Draw an icon to see it here.</p>
          ) : (
            (['light', 'dark'] as Mode[]).map((m) => {
              const lk = lookOf(theme, m)
              return (
                <div key={m} className={`pv-stage pv-scene-stage ${m}${frames ? ' show-frames' : ''}`} style={varsOf(lk)}>
                  <p className="pv-scene-mode">{m === 'light' ? 'Light' : 'Dark'} · {sceneIcon.name || 'Untitled'}</p>
                  {SCENES.map((sc) => (
                    <section key={sc.title} className="pv-scene">
                      <h3>{sc.title}</h3>
                      <div className="pv-scene-row">
                        {sc.spots.map((sp) => {
                          const px = theme.sizes[sp.role]
                          const bad = problemsAt(sceneIcon, px)
                          return (
                            <button key={sp.name} className={bad.length ? 'pv-spot bad' : 'pv-spot'} onClick={() => openAt(sceneIcon, px)} title={`${sp.name} · ${px} px. Click to edit the ${drawingFor(sceneIcon, px)} px drawing.${bad.length ? ` ${bad.join('; ')}.` : ''}`}>
                              <Surf on={sp.on} z={zoom}>
                                {sp.render({ icon: sceneIcon, look: lk, z: zoom, px })}
                              </Surf>
                              <small>{sp.short}</small>
                            </button>
                          )
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )
            })
          )}
        </div>
      ) : view === 'set' ? (
        <div className={stageClass} style={vars}>
          <div className="pv-set-pick" role="group" aria-label={`Icons to compare, up to ${SET_MAX}`}>
            <span className="pv-bar-label">Compare {setIcons.length} of up to {SET_MAX}</span>
            {drawn.map((i) => {
              const on = setIcons.some((x) => x.id === i.id)
              return (
                <button key={i.id} aria-pressed={on} className={on ? 'pv-chipbtn on' : 'pv-chipbtn'} disabled={!on && setIcons.length >= SET_MAX} onClick={() => togglePick(i.id)}>
                  <Glyph icon={i} size={i.source} display={14} />
                  {i.name || 'Untitled'}
                </button>
              )
            })}
          </div>
          {setIcons.length < 2 ? (
            <p className="pv-empty">Pick at least two icons to compare.</p>
          ) : (
            <table className="pv-table pv-set">
              <tbody>
                {SIZE_ROLES.map((r) => ({ r, px: theme.sizes[r] }))
                  .sort((a, b) => b.px - a.px)
                  .map(({ r, px }) => (
                    <tr key={r}>
                      <th scope="row" className="pv-rowhead">
                        <span title={ROLE_USE[r]}>
                          {ROLE_LABEL[r]} · {px} px
                        </span>
                      </th>
                      {setIcons.map((i) => (
                        <Cell key={i.id} icon={i} px={px} problems={problemsAt(i, px)} onOpen={openAt}>
                          <span className="pv-icon pv-set-icon" style={{ width: px * zoom, height: px * zoom }}>
                            <Glyph icon={i} size={drawingFor(i, px)} display={px * zoom} />
                          </span>
                        </Cell>
                      ))}
                    </tr>
                  ))}
              </tbody>
              <tfoot>
                <tr>
                  <th />
                  {setIcons.map((i) => (
                    <td key={i.id} className="pv-set-name">{i.name || 'Untitled'}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      ) : (
      <div className={stageClass} style={vars}>
          {!icons.length ? (
            <p className="pv-empty">
              {problemsOnly && listed.length
                ? 'No problems: nothing is stretched more than 25% and every drawing passes its guide checks.'
                : q
                  ? `No icon is called “${query.trim()}”.`
                  : which === 'current'
                    ? 'This icon is empty. Draw something, or switch to All icons.'
                    : 'Draw an icon to see it here.'}
            </p>
          ) : !cols.length ? (
            <p className="pv-empty">Nothing matches those filters. Turn on another colour or control group above.</p>
          ) : bySize ? (
            <table className="pv-table">
              <thead>
                <tr>
                  <th className="pv-corner" scope="col">
                    {icons.length} {icons.length === 1 ? 'icon' : 'icons'}
                  </th>
                  {roles.map((r, i) => {
                    const note = scalingNote(icons, r.px)
                    return (
                      <th key={r.role} scope="col" className="pv-colhead" tabIndex={0} aria-label={`${ROLE_LABEL[r.role]}, ${r.px} px`}>
                        <span className="pv-rule">
                          <em className={r.role === 'lg' || r.role === 'xl' ? 'pv-dw big' : 'pv-dw'}>{r.role}</em>
                        </span>
                        <span className="pv-pt">
                          {r.px}
                          {note.stretched && <i className="pv-warn" aria-hidden="true">▲</i>}
                        </span>
                        <span className="pv-short">{r.places.length} {r.places.length === 1 ? 'place' : 'places'}</span>
                        <span className={i > roles.length - 3 ? 'pv-tip end' : 'pv-tip'} role="tooltip">
                          <small>{ROLE_LABEL[r.role]} · {ROLE_USE[r.role]}</small>
                          <b>{r.px} px</b>
                          <span>{r.places.join(' · ')}</span>
                          <em className={note.stretched ? 'pv-scale stretched' : 'pv-scale'}>{note.text}</em>
                        </span>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {icons.map((icon) => (
                  <tr key={icon.id}>
                    <th scope="row" className="pv-rowhead">
                      <button onClick={() => onOpen(icon.id)} title="Open in the editor">
                        <Glyph icon={icon} size={icon.source} display={24} />
                        <span>{icon.name || 'Untitled'}</span>
                      </button>
                    </th>
                    {roles.map((r) => (
                      <Cell key={r.role} icon={icon} px={r.px} problems={problemAt(icon, r.px)} hide={problemsOnly} onOpen={openAt}>
                        <span className="pv-icon" style={{ width: r.px * zoom, height: r.px * zoom }}>
                          <Glyph icon={icon} size={drawingFor(icon, r.px)} display={r.px * zoom} />
                        </span>
                      </Cell>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="pv-table">
              <thead>
                <tr>
                  <th className="pv-corner" scope="col">
                    {icons.length} {icons.length === 1 ? 'icon' : 'icons'}
                  </th>
                  {cols.map((c, i) => {
                    const px = theme.sizes[c.role]
                    const note = scalingNote(icons, px)
                    const tipSide = i > cols.length - 4 ? 'pv-tip end' : 'pv-tip'
                    return (
                      <th key={c.key} scope="col" className={c.divider ? 'pv-colhead first' : 'pv-colhead'} tabIndex={0} aria-label={`${c.name}, ${c.spec}`}>
                        <span className="pv-rule">
                          {c.rule}
                          <em className={c.role === 'lg' || c.role === 'xl' ? 'pv-dw big' : 'pv-dw'}>{c.role}</em>
                        </span>
                        <span className="pv-pt" title={`${ROLE_LABEL[c.role]}: ${ROLE_USE[c.role]}`}>
                          {px}
                          {note.stretched && <i className="pv-warn" aria-hidden="true">▲</i>}
                        </span>
                        <span className="pv-short">
                          <i className="dot" style={{ background: colorOf(c.c, look) }} />
                          {c.short}
                        </span>
                        <span className={tipSide} role="tooltip">
                          <small>Rule {c.rule} · {c.group} · {ROLE_LABEL[c.role].toLowerCase()} icon</small>
                          <b>{c.name}</b>
                          <span>{c.spec}</span>
                          <span>Icon colour: {COLOR_LABEL[c.c]}</span>
                          <em className={note.stretched ? 'pv-scale stretched' : 'pv-scale'}>
                            {note.text}
                            {note.stretched && ' · scaled more than 25% from its master'}
                          </em>
                        </span>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {icons.map((icon) => (
                  <tr key={icon.id}>
                    <th scope="row" className="pv-rowhead">
                      <button onClick={() => onOpen(icon.id)} title="Open in the editor">
                        <Glyph icon={icon} size={icon.source} display={24} />
                        <span>{icon.name || 'Untitled'}</span>
                      </button>
                    </th>
                    {cols.map((c) => {
                      const px = theme.sizes[c.role]
                      return (
                        <Cell key={c.key} first={c.divider} icon={icon} px={px} problems={problemAt(icon, px)} hide={problemsOnly} onOpen={openAt}>
                          <Surf on={c.on} z={zoom}>
                            {c.render({ icon, look, z: zoom, px })}
                          </Surf>
                        </Cell>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
      {editing && <ThemeDialog key={editing.theme.id + editing.title} icon={sceneIcon} theme={editing.theme} title={editing.title} startWithImport={editing.importing} onSave={saveTheme} onClose={() => setEditing(null)} />}
    </div>
  )
}

/** One cell: click to edit the drawing this size uses. A cell with a problem is marked; with `hide`, a fine one is left blank. */
function Cell({ icon, px, problems, hide, first, onOpen, children }: { icon: Icon; px: number; problems: string[]; hide?: boolean; first?: boolean; onOpen: (i: Icon, px: number) => void; children: ReactNode }) {
  const cls = [first && 'first', problems.length && 'pv-bad'].filter(Boolean).join(' ') || undefined
  if (hide && !problems.length) return <td className={cls} />
  const title = cellTitle(icon, px) + (problems.length ? `. ${problems.join('; ')}` : '') + '. Click to edit that drawing.'
  return (
    <td className={cls}>
      <button className="pv-cell" title={title} onClick={() => onOpen(icon, px)}>
        {children}
      </button>
    </td>
  )
}

function cellTitle(icon: Icon, px: number): string {
  const s = scaling(icon, px)
  const r = (n: number) => Math.round(n * 100) / 100
  return `${icon.name || 'Untitled'} at ${px} px: the ${s.master} drawing, stroke ${r(s.stroke)}${s.stretched ? ' (stretched more than 25%)' : ''}`
}
