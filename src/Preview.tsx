import { useState, type CSSProperties, type ReactNode } from 'react'
import { isBlank } from './export'
import type { Icon } from './model'
import { Glyph } from './ProofStrip'
import { colorOf, COLOR_LABEL, COLOR_TYPES, nearest, scaling, scalingNote, THEMES, type ColorKey, type Theme } from './previewTheme'
import { SECTIONS, type P, type Surface } from './previewSpots'
import type { Editor } from './store'

/* ---------- Where icons sit ---------- */

type Place = 'background' | 'panel' | 'sheet'
type Fill = 'glass' | 'accentGlass' | 'accent' | 'faint' | 'dot' | 'systemRed' | 'green' | 'red' | 'pennant' | 'swatch' | 'menu'
type Chip = { fill: Fill; shape: 'circle' | 'pill' | 'tile'; size: number }
type Treatment = { c: ColorKey; on: Place; chip?: Chip; note?: string; size?: number }
type Group = { size: number; title?: string; where: string; common?: boolean; t: Treatment[] }

const FILL_LABEL: Record<Fill, string> = {
  glass: 'glass',
  accentGlass: 'accent glass',
  accent: 'accent',
  faint: 'faint',
  dot: 'primary 8%',
  systemRed: 'red',
  green: 'green',
  red: 'red',
  pennant: 'pennant',
  swatch: 'swatch',
  menu: 'menu',
}

const glass = (size: number, shape: Chip['shape'] = 'circle'): Chip => ({ fill: 'glass', shape, size })
const accentGlass = (size: number, shape: Chip['shape'] = 'circle'): Chip => ({ fill: 'accentGlass', shape, size })

const GROUPS: Group[] = [
  { size: 6, where: 'Bullet dots in info sheets', t: [{ c: 'accent', on: 'sheet' }] },
  {
    size: 8,
    where: 'Period dots, done or missed per week',
    t: [
      { c: 'green', on: 'panel', chip: { fill: 'dot', shape: 'circle', size: 16 }, note: 'done' },
      { c: 'red', on: 'panel', chip: { fill: 'dot', shape: 'circle', size: 16 }, note: 'missed' },
      { c: 'secondary', on: 'panel', chip: { fill: 'dot', shape: 'circle', size: 16 } },
    ],
  },
  {
    size: 9,
    where: 'Outcome dot ✕ and ?, points arrows ▲▼, compare flag',
    t: [
      { c: 'secondary', on: 'panel' },
      { c: 'green', on: 'panel', note: 'arrow up' },
      { c: 'red', on: 'panel', note: 'arrow down' },
    ],
  },
  {
    size: 10.5,
    where: 'Collapsed pager letters, block-chip ✕, small chevrons',
    t: [
      { c: 'accent', on: 'background', chip: glass(24, 'pill') },
      { c: 'secondary', on: 'background', chip: glass(24, 'pill') },
    ],
  },
  {
    size: 11,
    where: 'Outcome dot ✓, gauge marker, row chevrons, week-plan items',
    t: [
      { c: 'onAccent', on: 'panel', chip: { fill: 'accent', shape: 'circle', size: 20 }, note: 'outcome ✓' },
      { c: 'accent', on: 'panel' },
      { c: 'tertiary', on: 'panel' },
    ],
  },
  {
    size: 12,
    where: 'Date arrows and back-to-today, stat icon, picker chevron, external-link arrow',
    t: [
      { c: 'accent', on: 'background' },
      { c: 'primary', on: 'background', chip: glass(28, 'pill') },
      { c: 'accent', on: 'background', chip: glass(28, 'pill'), note: 'highlighted' },
      { c: 'secondary', on: 'panel' },
      { c: 'tertiary', on: 'panel' },
    ],
  },
  {
    size: 13,
    where: 'Header letters D·W·M, trophy on a tile, Profile chevrons, source icons',
    t: [
      { c: 'accent', on: 'background', note: 'on' },
      { c: 'secondary', on: 'background', note: 'off' },
      { c: 'white', on: 'panel', chip: { fill: 'pennant', shape: 'tile', size: 34 } },
      { c: 'tertiary', on: 'panel' },
    ],
  },
  {
    size: 14,
    where: "Today's ✓ ✕ undo buttons, info-sheet points, Settings rows, week button, + and › on period rows",
    t: [
      { c: 'accent', on: 'background', chip: glass(40) },
      { c: 'accent', on: 'sheet' },
      { c: 'accent', on: 'panel' },
      { c: 'accent', on: 'panel', chip: { fill: 'faint', shape: 'circle', size: 28 } },
    ],
  },
  {
    size: 15,
    common: true,
    where: 'Card titles, folded title pill, list rows, calendar circle, flame on sets',
    t: [
      { c: 'accent', on: 'panel' },
      { c: 'accent', on: 'background', chip: glass(32, 'pill') },
      { c: 'accent', on: 'panel', chip: { fill: 'faint', shape: 'circle', size: 30 } },
    ],
  },
  {
    size: 16,
    common: true,
    where: 'Chips, pill-header back and close, pill actions, card action button, routine and prediction rows, checkmark badge',
    t: [
      { c: 'primary', on: 'background', chip: glass(32, 'pill'), note: 'chip off' },
      { c: 'onAccent', on: 'background', chip: accentGlass(32, 'pill'), note: 'chip on' },
      { c: 'primary', on: 'background', chip: glass(40), note: 'pill header' },
      { c: 'accent', on: 'panel' },
    ],
  },
  {
    size: 17,
    where: 'ⓘ info, pen edit, keyboard-down, floating close, habit icon in Review',
    t: [
      { c: 'secondary', on: 'panel', note: 'ⓘ' },
      { c: 'accent', on: 'panel' },
      { c: 'accent', on: 'background', chip: glass(44) },
    ],
  },
  {
    size: 18,
    common: true,
    where: 'Standard 44 pt round button, swipe trash, large trophy, picked-row circles, schedule buttons',
    t: [
      { c: 'primary', on: 'background', chip: glass(44) },
      { c: 'onAccent', on: 'background', chip: accentGlass(44) },
      { c: 'white', on: 'background', chip: { fill: 'systemRed', shape: 'circle', size: 44 }, note: 'trash' },
    ],
  },
  {
    size: 19,
    where: 'Profile button in a pill, Log anything kind circles',
    t: [
      { c: 'accent', on: 'background', chip: glass(36, 'pill') },
      { c: 'accent', on: 'background', chip: glass(52), note: 'off' },
      { c: 'onAccent', on: 'background', chip: accentGlass(52), note: 'on' },
    ],
  },
  {
    size: 20,
    where: 'Heading glyph by a pushed title, select circles ○ ✓, swatch ✓, Discover ⊖ remove',
    t: [
      { c: 'accent', on: 'background' },
      { c: 'accent', on: 'panel' },
      { c: 'secondary', on: 'panel', note: 'off' },
      { c: 'white', on: 'panel', chip: { fill: 'swatch', shape: 'circle', size: 32 } },
      { c: 'systemRed', on: 'panel', note: 'remove' },
    ],
  },
  {
    size: 21,
    where: 'Profile button in the header, goal carousel icon',
    t: [
      { c: 'primary', on: 'background', chip: glass(44) },
      { c: 'accent', on: 'panel' },
    ],
  },
  {
    size: 22,
    where: 'Floating +, icon picker grid, routine step tick',
    t: [
      { c: 'onAccent', on: 'background', chip: accentGlass(56) },
      { c: 'primary', on: 'sheet', note: 'picker' },
      { c: 'secondary', on: 'panel', note: 'tick off' },
      { c: 'accent', on: 'panel', note: 'tick on' },
    ],
  },
  { size: 23, where: 'Discover tile icon', t: [{ c: 'accent', on: 'panel' }] },
  {
    size: 26,
    where: 'Big title glyph on Home and root pages, prediction root icon, big routine tick',
    t: [
      { c: 'accent', on: 'background' },
      { c: 'accent', on: 'panel' },
    ],
  },
  { size: 28, where: "Compare's = icon", t: [{ c: 'accent', on: 'panel' }] },
  { size: 30, where: 'Empty-chart icon', t: [{ c: 'accent', on: 'panel' }] },
  {
    size: 13,
    title: 'Ring × 0.3',
    where: 'Result ring ✓ ✕ on a 42 pt ring, reached ring ✓, hourglass on a 50 pt ring',
    t: [
      { c: 'white', on: 'panel', chip: { fill: 'green', shape: 'circle', size: 42 } },
      { c: 'white', on: 'panel', chip: { fill: 'red', shape: 'circle', size: 42 } },
      { c: 'accent', on: 'panel', note: 'reached ring' },
      { c: 'secondary', on: 'panel', size: 15, note: 'hourglass' },
    ],
  },
  {
    size: 17,
    title: 'iOS ≈ 17',
    where: 'Drawn by the system: tab bar and long-press menus (approximate)',
    t: [
      { c: 'accent', on: 'background', chip: glass(40, 'pill'), note: 'tab selected' },
      { c: 'grey', on: 'background', chip: glass(40, 'pill'), note: 'tab' },
      { c: 'primary', on: 'background', chip: { fill: 'menu', shape: 'tile', size: 40 }, note: 'menu' },
      { c: 'systemRed', on: 'background', chip: { fill: 'menu', shape: 'tile', size: 40 }, note: 'Delete' },
    ],
  },
]

const SURFACE_LABEL: Record<Place, string> = { background: 'background', panel: 'panel', sheet: 'sheet' }

function describe(t: Treatment): string {
  const where = t.chip ? `${FILL_LABEL[t.chip.fill]} ${t.chip.shape === 'tile' ? 'tile' : t.chip.shape} ${t.chip.size}` : SURFACE_LABEL[t.on]
  return `${COLOR_LABEL[t.c]} on ${where}${t.note ? ` · ${t.note}` : ''}`
}

/* ---------- The page: one row per icon, one column per placement ---------- */

const ZOOMS = [1, 2, 3]

type Col = {
  key: string
  group: string
  short: string
  name: string
  spec: string
  c: ColorKey
  pt: number
  on: Surface
  render: (p: P) => ReactNode
  /** First of the "More placements" columns, so it gets a divider. */
  divider?: boolean
}

/**
 * The main controls, most important first: the 44 pt round buttons and chips that
 * appear on almost every screen, then cards and rows, the folded pill and the tab bar,
 * down to the rarer pager letters, stat pills and Discover.
 */
const PRIORITY: [name: string, short: string][] = [
  ['Header button · plain', 'Header'],
  ['Round action button · plain', 'Round'],
  ['Header button · prominent / done', 'Header on'],
  ['Round action button · prominent', 'Round on'],
  ['Expanding chip · off', 'Chip'],
  ['Expanding chip · on', 'Chip on'],
  ['Card title icon', 'Card title'],
  ['Card action (pen etc.)', 'Card action'],
  ['List rows (Settings, Profile, Log book)', 'List row'],
  ['Folded title pill · back / close', 'Pill back'],
  ['Folded title pill · actions, ⋯', 'Pill action'],
  ['Folded title pill · done', 'Pill done'],
  ['Floating +', 'Floating +'],
  ['Tab bar · selected', 'Tab on'],
  ['Tab bar · not selected', 'Tab'],
  ['Labelled choice chip · off', 'Label chip'],
  ['Labelled choice chip · on', 'Label chip on'],
  ['Header profile', 'Profile'],
  ['Folded title pill · profile', 'Pill profile'],
  ['Folded title pill · screen glyph', 'Pill title'],
  ['History measure pill', 'History'],
  ['Keyboard-down', 'Keyboard'],
  ['ⓘ info', 'Info'],
  ['Day row control · on', 'Day on'],
  ['Day row control · off', 'Day'],
  ['Pager letter · on', 'Pager on'],
  ['Pager letter · off', 'Pager'],
  ['Pager letter · collapsed, on', 'Mini pager on'],
  ['Pager letter · collapsed, off', 'Mini pager'],
  ['Date arrows', 'Date arrow'],
  ['Date arrows · disabled', 'Arrow off'],
  ['Stat pill', 'Stat'],
  ['Stat pill · highlighted', 'Stat on'],
  ['Eyebrow pill', 'Eyebrow'],
  ['Row chevron slot', 'Chevron'],
  ['Discover search result', 'Search row'],
  ['Discover tile · empty action', 'Add action'],
  ['Discover tile', 'Tile'],
]

const ALL_SPOTS = SECTIONS.flatMap((s) => s.spots.map((x) => ({ ...x, group: s.title })))
const rank = (name: string) => {
  const i = PRIORITY.findIndex(([n]) => n === name)
  return i < 0 ? PRIORITY.length : i
}

const MAIN_COLS: Col[] = [...ALL_SPOTS]
  .sort((a, b) => rank(a.name) - rank(b.name))
  .map((x) => ({
    key: `${x.group}/${x.name}`,
    group: x.group,
    short: PRIORITY[rank(x.name)]?.[1] ?? x.name,
    name: x.name,
    spec: x.spec,
    c: x.c,
    pt: x.pt,
    on: x.on,
    render: x.render,
  }))

function moreCols(groups: Group[]): Col[] {
  return groups.flatMap((g, gi) =>
    g.t.map((t, ti) => ({
      key: `more/${gi}/${ti}`,
      group: `More · ${g.title ?? `${g.size} pt`}`,
      short: t.note ?? (t.chip ? FILL_LABEL[t.chip.fill] : t.on),
      name: describe(t),
      spec: g.where,
      c: t.c,
      pt: t.size ?? g.size,
      on: t.on,
      render: (p: P) => <Cell icon={p.icon} pt={t.size ?? g.size} t={t} theme={p.theme} zoom={p.z} />,
    })),
  ).map((c, i) => (i === 0 ? { ...c, divider: true } : c))
}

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
  // Discover's 136 pt tile makes every row tall, so it starts hidden.
  const [hiddenSections, setHiddenSections] = useState<Set<string>>(() => new Set(['Discover']))
  const [sizeFilter, setSizeFilter] = useState('all')
  const [which, setWhich] = useState<'all' | 'current'>('all')
  const [query, setQuery] = useState('')
  const [zoom, setZoom] = useState(1)
  const [frames, setFrames] = useState(false)
  const [more, setMore] = useState(false)

  const theme = THEMES.find((t) => t.name === themeName)!
  const shownKeys = new Set(COLOR_TYPES.filter((c) => !hidden.has(c.id)).flatMap((c) => c.keys))

  const q = query.trim().toLowerCase()
  const icons = (which === 'current' ? [ed.icon] : ed.library.icons).filter(
    (i) => !isBlank(i) && (!q || (i.name || 'untitled').toLowerCase().includes(q)),
  )

  const groups = GROUPS.filter((g) => {
    if (sizeFilter === 'common') return g.common
    if (sizeFilter !== 'all') return g.size === Number(sizeFilter) && !g.title
    return true
  })
  const cols = [...MAIN_COLS.filter((c) => !hiddenSections.has(c.group)), ...(more ? moreCols(groups) : [])].filter((c) => shownKeys.has(c.c))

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
    '--pv-sheet': theme.sheet,
    '--pv-red': theme.dark ? '#FF453A' : '#FF3B30',
    background: `radial-gradient(70% 55% at 50% 40%, ${theme.mesh.centre}, transparent), linear-gradient(160deg, ${theme.mesh.from}, ${theme.mesh.to})`,
    color: theme.primary,
  } as CSSProperties

  const sizes = [...new Set(GROUPS.filter((g) => !g.title).map((g) => g.size))]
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
            <button aria-pressed={more} className={more ? 'pv-chipbtn on' : 'pv-chipbtn'} onClick={() => setMore(!more)} title="Every placement by size, from the full list">
              More placements
            </button>
            {more && (
              <select aria-label="Sizes for more placements" value={sizeFilter} onChange={(e) => setSizeFilter(e.target.value)}>
                <option value="all">All sizes</option>
                <option value="common">Most used (15, 16, 18)</option>
                {sizes.map((s) => (
                  <option key={s} value={s}>{s} pt</option>
                ))}
              </select>
            )}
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
                  const note = scalingNote(icons, c.pt)
                  const tipSide = i > cols.length - 4 ? 'pv-tip end' : 'pv-tip'
                  return (
                    <th key={c.key} scope="col" className={c.divider ? 'pv-colhead first' : 'pv-colhead'} tabIndex={0} aria-label={`${c.name}, ${c.spec}`}>
                      <span className="pv-pt">
                        {c.pt}
                        {note.stretched && <i className="pv-warn" aria-hidden="true">▲</i>}
                      </span>
                      <span className="pv-short">
                        <i className="dot" style={{ background: colorOf(c.c, theme) }} />
                        {c.short}
                      </span>
                      <span className={tipSide} role="tooltip">
                        <small>{c.group}</small>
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
                    <td key={c.key} className={c.divider ? 'first' : undefined} title={cellTitle(icon, c.pt)}>
                      <Surf on={c.on} z={zoom}>
                        {c.render({ icon, theme, z: zoom })}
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

function cellTitle(icon: Icon, pt: number): string {
  const s = scaling(icon, pt)
  const r = (n: number) => Math.round(n * 100) / 100
  return `${icon.name || 'Untitled'} at ${pt} pt: the ${s.master} master × ${r(s.scale)}, stroke ${r(s.stroke)}${s.stretched ? ' (stretched)' : ''}`
}

function Cell({ icon, pt, t, theme, zoom }: { icon: Icon; pt: number; t: Treatment; theme: Theme; zoom: number }) {
  const drawn = nearest(icon, pt)
  const title = `${icon.name || 'Untitled'} · drawn at ${drawn}, shown at ${pt} pt`
  let art: ReactNode = <Glyph icon={icon} size={drawn} display={pt * zoom} />
  const c = t.chip
  if (c) {
    const h = c.size * zoom
    const style: CSSProperties = {
      width: c.shape === 'pill' ? h + 22 * zoom : h,
      height: h,
      borderRadius: c.shape === 'tile' ? 10 * zoom : h / 2,
    }
    if (c.fill === 'pennant') {
      art = (
        <span className="pv-ring" style={{ width: h * 0.72, height: h * 0.72 }}>
          {art}
        </span>
      )
    }
    art = (
      <span className={`pv-chip fill-${c.fill}`} style={style}>
        {art}
      </span>
    )
  }
  return (
    <span className="pv-cell" title={title} style={{ color: colorOf(t.c, theme) }}>
      {art}
    </span>
  )
}
