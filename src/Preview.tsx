import { useState, type CSSProperties, type ReactNode } from 'react'
import { isBlank } from './core/export'
import type { Icon } from './core/model'
import { Glyph } from './ProofStrip'
import { newThemeId, ROLE_LABEL, ROLE_USE, starterTheme, themesOf, type Mode, type SizeRole, type Theme } from './core/theme'
import { colorOf, COLOR_LABEL, COLOR_TYPES, lookOf, scaling, scalingNote, type ColorKey } from './previewTheme'
import { SECTIONS, type P, type Surface } from './previewSpots'
import type { Editor } from './store'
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

function Surf({ on, z, children }: { on: Surface; z: number; children: ReactNode }) {
  if (on === 'background') return <>{children}</>
  const cls = on === 'glassbar' ? 'pv-surf glassbar fill-glass' : `pv-surf ${on}`
  return (
    <span className={cls} style={on === 'list' ? { width: 200 * z } : undefined}>
      {children}
    </span>
  )
}

export function Preview({ ed, onOpen }: { ed: Editor; onOpen: (id: string) => void }) {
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
  const icons = (which === 'current' ? [ed.icon] : ed.library.icons).filter(
    (i) => !isBlank(i) && (!q || (i.name || 'untitled').toLowerCase().includes(q)),
  )

  const cols = colsFor(theme).filter((c) => !hiddenSections.has(c.group) && shownKeys.has(c.c))

  const flip = (set: Set<string>, id: string) => {
    const next = new Set(set)
    if (!next.delete(id)) next.add(id)
    return next
  }

  const toggleColor = (id: string, solo: boolean) =>
    setHidden(solo ? new Set(COLOR_TYPES.map((c) => c.id).filter((x) => x !== id)) : flip(hidden, id))

  const vars = {
    '--pv-accent': look.accent,
    '--pv-on-accent': look.onAccent,
    '--pv-primary': look.text,
    '--pv-secondary': look.textMuted,
    '--pv-quaternary': `color-mix(in srgb, ${look.textFaint} 55%, transparent)`,
    '--pv-panel': look.surface,
    '--pv-raised': look.raised,
    '--pv-sheet': look.background,
    '--pv-red': look.danger,
    background: `radial-gradient(70% 55% at 50% 40%, color-mix(in srgb, ${look.accent} 14%, ${look.background}), transparent), ${look.background}`,
    color: look.text,
    fontFamily: look.font,
  } as CSSProperties

  const stageClass = ['pv-stage', look.dark ? 'dark' : 'light', frames && 'show-frames'].filter(Boolean).join(' ')

  return (
    <div className="preview">
      <div className="pv-controls" role="toolbar" aria-label="Preview options">
        <div className="pv-bar">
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
              <button className="pv-link" onClick={() => setEditing({ theme: { ...theme, id: newThemeId(), name: `${theme.name} copy` }, title: 'Duplicate theme' })}>Duplicate</button>
            )}
            {own.some((t) => t.id === theme.id) && (
              <button className="pv-link" title="⌘Z brings it back" onClick={() => { ed.setThemes(own.filter((t) => t.id !== theme.id)); setThemeId('') }}>Delete</button>
            )}
            <button className="pv-link" onClick={() => setEditing({ theme: fresh(`Theme ${own.length + 1}`), title: 'New theme' })}>New</button>
            <button className="pv-link" onClick={() => setEditing({ theme: fresh('Imported'), title: 'Import a theme', importing: true })}>Import</button>
          </div>
          <div className="seg" role="radiogroup" aria-label="Light or dark">
            {(['light', 'dark'] as Mode[]).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
                {m === 'light' ? 'Light' : 'Dark'}
              </button>
            ))}
          </div>
          <div className="seg" role="radiogroup" aria-label="Icons">
            <button role="radio" aria-checked={which === 'all'} className={which === 'all' ? 'on' : ''} onClick={() => setWhich('all')}>
              All icons
            </button>
            <button role="radio" aria-checked={which === 'current'} className={which === 'current' ? 'on' : ''} onClick={() => setWhich('current')}>
              {ed.icon.name || 'This icon'}
            </button>
          </div>
          {which === 'all' && <input className="search" type="search" placeholder="Find an icon" aria-label="Find an icon" value={query} onChange={(e) => setQuery(e.target.value)} />}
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

        <div className="pv-bar">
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
        </div>
      </div>

      {!own.length && (
        <p className="pv-starter">
          This is a plain starter theme. Make one in your own colours, sizes and font, or import your CSS variables, to see the icons in your UI.
          <button className="primary" onClick={() => setEditing({ theme: fresh('My theme'), title: 'New theme' })}>Create theme</button>
        </p>
      )}

      <div className={stageClass} style={vars}>
        {!icons.length ? (
          <p className="pv-empty">
            {q ? `No icon is called “${query.trim()}”.` : which === 'current' ? 'This icon is empty. Draw something, or switch to All icons.' : 'Draw an icon to see it here.'}
          </p>
        ) : !cols.length ? (
          <p className="pv-empty">Nothing matches those filters. Turn on another colour or control group above.</p>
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
                  {cols.map((c) => (
                    <td key={c.key} className={c.divider ? 'first' : undefined} title={cellTitle(icon, theme.sizes[c.role])}>
                      <Surf on={c.on} z={zoom}>
                        {c.render({ icon, look, z: zoom, px: theme.sizes[c.role] })}
                      </Surf>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing && <ThemeDialog key={editing.theme.id + editing.title} theme={editing.theme} title={editing.title} startWithImport={editing.importing} onSave={saveTheme} onClose={() => setEditing(null)} />}
    </div>
  )
}

function cellTitle(icon: Icon, px: number): string {
  const s = scaling(icon, px)
  const r = (n: number) => Math.round(n * 100) / 100
  return `${icon.name || 'Untitled'} at ${px} px: the ${s.master} drawing, stroke ${r(s.stroke)}${s.stretched ? ' (stretched more than 25%)' : ''}`
}
