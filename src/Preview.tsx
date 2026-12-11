import { useState, type CSSProperties, type ReactNode } from 'react'
import { isBlank } from './core/export'
import type { Icon } from './core/model'
import { Glyph } from './ProofStrip'
import { colorOf, COLOR_LABEL, COLOR_TYPES, LARGE_BOOST, scaling, scalingNote, THEMES, type ColorKey, type Drawing } from './previewTheme'
import { SECTIONS, type P, type Surface } from './previewSpots'
import type { Editor } from './store'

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
  pt: number
  drawing: Drawing
  on: Surface
  render: (p: P) => ReactNode
  /** First column of a section, so it gets a divider. */
  divider?: boolean
}

/** The size a place shows its icon at: the 24 drawing is enlarged 1.15×. */
const shownPt = (c: { pt: number; drawing: Drawing }) => c.pt * (c.drawing === 24 ? LARGE_BOOST : 1)

/** Biggest icon on the left, smallest on the right; places the same size keep the rules' order. */
const ALL_COLS: Col[] = SECTIONS.flatMap((s) => s.spots.map((x) => ({ ...x, key: `${s.title}/${x.rule}/${x.name}`, group: s.title })))
  .map((c, i) => ({ c, i }))
  .sort((a, b) => shownPt(b.c) - shownPt(a.c) || a.i - b.i)
  .map(({ c }) => c)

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
  const [themeName, setThemeName] = useState('Jade')
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [hiddenSections, setHiddenSections] = useState<Set<string>>(() => new Set())
  const [which, setWhich] = useState<'all' | 'current'>('all')
  const [query, setQuery] = useState('')
  const [zoom, setZoom] = useState(1)
  const [frames, setFrames] = useState(false)

  const theme = THEMES.find((t) => t.name === themeName)!
  const shownKeys = new Set(COLOR_TYPES.filter((c) => !hidden.has(c.id)).flatMap((c) => c.keys))

  const q = query.trim().toLowerCase()
  const icons = (which === 'current' ? [ed.icon] : ed.library.icons).filter(
    (i) => !isBlank(i) && (!q || (i.name || 'untitled').toLowerCase().includes(q)),
  )

  const cols = ALL_COLS.filter((c) => !hiddenSections.has(c.group) && shownKeys.has(c.c))

  const flip = (set: Set<string>, id: string) => {
    const next = new Set(set)
    if (!next.delete(id)) next.add(id)
    return next
  }

  const toggleColor = (id: string, solo: boolean) =>
    setHidden(solo ? new Set(COLOR_TYPES.map((c) => c.id).filter((x) => x !== id)) : flip(hidden, id))

  const vars = {
    '--pv-accent': theme.accent,
    '--pv-on-accent': theme.onAccent,
    '--pv-primary': theme.primary,
    '--pv-secondary': theme.secondary,
    '--pv-quaternary': theme.quaternary,
    '--pv-panel': theme.panel,
    '--pv-raised': theme.raised,
    '--pv-sheet': theme.sheet,
    '--pv-red': theme.dark ? '#FF453A' : '#FF3B30',
    background: `radial-gradient(70% 55% at 50% 40%, ${theme.mesh.centre}, transparent), linear-gradient(160deg, ${theme.mesh.from}, ${theme.mesh.to})`,
    color: theme.primary,
  } as CSSProperties

  const stageClass = ['pv-stage', theme.dark ? 'dark' : 'light', frames && 'show-frames'].filter(Boolean).join(' ')

  return (
    <div className="preview">
      <div className="pv-controls" role="toolbar" aria-label="Preview options">
        <div className="pv-bar">
          <div className="seg" role="radiogroup" aria-label="Theme">
            {THEMES.map((t) => (
              <button key={t.name} role="radio" aria-checked={t.name === themeName} className={t.name === themeName ? 'on' : ''} onClick={() => setThemeName(t.name)}>
                <i className="dot" style={{ background: t.accent }} />
                {t.name}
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
                <i className="dot" style={{ background: colorOf(c.swatch, theme), boxShadow: 'inset 0 0 0 1px rgb(0 0 0 / 0.25)' }} />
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
                  const note = scalingNote(icons, c.pt, c.drawing)
                  const tipSide = i > cols.length - 4 ? 'pv-tip end' : 'pv-tip'
                  return (
                    <th key={c.key} scope="col" className={c.divider ? 'pv-colhead first' : 'pv-colhead'} tabIndex={0} aria-label={`${c.name}, ${c.spec}`}>
                      <span className="pv-rule">
                        {c.rule}
                        <em className={c.drawing === 24 ? 'pv-dw big' : 'pv-dw'}>{c.drawing}</em>
                      </span>
                      <span className="pv-pt" title={c.drawing === 24 ? `${c.pt} pt × ${LARGE_BOOST}` : undefined}>
                        {Math.round(shownPt(c) * 10) / 10}
                        {note.stretched && <i className="pv-warn" aria-hidden="true">▲</i>}
                      </span>
                      <span className="pv-short">
                        <i className="dot" style={{ background: colorOf(c.c, theme) }} />
                        {c.short}
                      </span>
                      <span className={tipSide} role="tooltip">
                        <small>Rule {c.rule} · {c.group}</small>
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
                    <td key={c.key} className={c.divider ? 'first' : undefined} title={cellTitle(icon, c.pt, c.drawing)}>
                      <Surf on={c.on} z={zoom}>
                        {c.render({ icon, theme, z: zoom, d: c.drawing })}
                      </Surf>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}

function cellTitle(icon: Icon, pt: number, drawing: Drawing): string {
  const s = scaling(icon, pt, drawing)
  const r = (n: number) => Math.round(n * 100) / 100
  const boost = drawing === 24 ? ` (× ${r(s.shown / pt)} for the 24 drawing)` : ''
  return `${icon.name || 'Untitled'} at ${pt} pt${boost}: the ${s.master} drawing shown at ${r(s.shown)}, stroke ${r(s.stroke)}${s.stretched ? ' (stretched)' : ''}`
}
