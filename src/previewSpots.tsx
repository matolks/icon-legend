import type { CSSProperties, ReactNode } from 'react'
import type { Icon } from './core/model'
import { Glyph } from './ProofStrip'
import type { SizeRole } from './core/theme'
import { colorOf, drawingFor, type ColorKey, type Look } from './previewTheme'

/**
 * Every place a library icon sits in the app, one per rule in the icon rules table, drawn
 * to its spec (size, frame, surface, colour). Weights (semibold, bold) are listed but not
 * applied: the icons are drawn at one stroke weight.
 */

/** `px` is the size the place's role has in the theme; `look` is the theme in one mode. */
export type P = { icon: Icon; look: Look; z: number; px: number }

/** `background` sits straight on the mesh; `glassbar` puts the whole strip on one glass bar; `list` stacks rows inside one panel. */
export type Surface = 'background' | 'panel' | 'sheet' | 'glassbar' | 'list'

export type Spot = {
  /** The rule's number in the table, like 2 or 11a. */
  rule: string
  name: string
  /** A few words for the column head. */
  short: string
  spec: string
  /** The icon's colour, which the colour filter keys on. */
  c: ColorKey
  /** The icon size this place asks the theme for. */
  role: SizeRole
  on: Surface
  render: (p: P) => ReactNode
}

export type Section = { title: string; note?: string; spots: Spot[] }

type Fill = 'glass' | 'accentGlass' | 'accent' | 'faint'

type Font = 'switzer' | 'cabinet'

/** A corner radius drawn for a 12 px card radius, scaled to the theme's. */
const R = (p: P, n: number) => ((n * p.look.radius) / 12) * p.z

const name = (p: P) => p.icon.name || 'Untitled'

/** The icon at the place's role size in a `frame` at least that big, from the nearest drawing. */
function ico(p: P, c: ColorKey, frame?: [number, number], style?: CSSProperties) {
  const w = Math.max(frame?.[0] ?? 0, p.px)
  const h = Math.max(frame?.[1] ?? 0, p.px)
  return (
    <span className="pv-icon" style={{ width: w * p.z, height: h * p.z, color: colorOf(c, p.look), ...style }}>
      <Glyph icon={p.icon} size={drawingFor(p.icon, p.px)} display={p.px * p.z} />
    </span>
  )
}

type BoxOpts = { h?: number; minH?: number; w?: number; px?: number; py?: number; gap?: number; round?: number; style?: CSSProperties }

function box(p: P, fill: Fill, o: BoxOpts, ...children: ReactNode[]) {
  const z = p.z
  return (
    <span
      className={`pv-box fill-${fill}`}
      style={{
        height: o.h && o.h * z,
        minHeight: o.minH && o.minH * z,
        width: o.w && o.w * z,
        padding: `${(o.py ?? 0) * z}px ${(o.px ?? 0) * z}px`,
        gap: (o.gap ?? 0) * z,
        borderRadius: o.round !== undefined ? R(p, o.round) : 999,
        ...o.style,
      }}
    >
      {children}
    </span>
  )
}

const circle = (p: P, fill: Fill, d: number, child: ReactNode) => box(p, fill, { h: d, w: d }, child)

function text(p: P, s: string, size: number, weight: number, _font: Font, c: ColorKey, style?: CSSProperties) {
  return (
    <span className="pv-text" style={{ font: `${weight} ${size * p.z}px/1.1 ${p.look.font}`, color: colorOf(c, p.look), ...style }}>
      {s}
    </span>
  )
}

function chevron(p: P, pt: number, c: ColorKey) {
  return (
    <svg className="pv-chev" width={pt * 0.55 * p.z} height={pt * p.z} viewBox="0 0 6 11" aria-hidden="true">
      <path d="M1 1l4 4.5L1 10" fill="none" stroke={colorOf(c, p.look)} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** A dot in the top right corner of `child`: a badge, or a waiting workout. */
function badge(p: P, child: ReactNode, colour: string, d = 8, inset = 6) {
  const z = p.z
  return (
    <span className="pv-badged">
      {child}
      <i style={{ width: d * z, height: d * z, top: inset * z, right: inset * z, background: colour }} />
    </span>
  )
}

const RED = (p: P) => colorOf('danger', p.look)

export const SECTIONS: Section[] = [
  {
    title: 'Bars & headers',
    spots: [
      {
        rule: '1',
        name: 'Tab bar · selected',
        short: 'Tab on',
        spec: 'accent · system glass tab bar',
        c: 'accent',
        role: 'lg',
        on: 'glassbar',
        render: (p) => ico(p, 'accent', [56, 44]),
      },
      {
        rule: '1',
        name: 'Tab bar · not selected',
        short: 'Tab',
        spec: 'system gray',
        c: 'muted',
        role: 'lg',
        on: 'glassbar',
        render: (p) => ico(p, 'muted', [56, 44]),
      },
      {
        rule: '2',
        name: 'Header circle button',
        short: 'Header',
        spec: 'primary · glass 44 circle',
        c: 'text',
        role: 'md',
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 'text')),
      },
      {
        rule: '2',
        name: 'Header circle button · Profile',
        short: 'Profile',
        spec: 'primary · glass 44 circle',
        c: 'text',
        role: 'lg',
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 'text')),
      },
      {
        rule: '2a',
        name: 'Header button · prominent action',
        short: 'Header on',
        spec: 'on-accent · accent-tinted glass 44 circle · badge dot on-accent',
        c: 'onAccent',
        role: 'md',
        on: 'background',
        render: (p) => badge(p, circle(p, 'accentGlass', 44, ico(p, 'onAccent')), colorOf('onAccent', p.look)),
      },
      {
        rule: '2b',
        name: 'Header badge dot (not prominent)',
        short: 'Badge',
        spec: '',
        c: 'text',
        role: 'md',
        on: 'background',
        render: (p) => badge(p, circle(p, 'glass', 44, ico(p, 'text')), colorOf('accent', p.look)),
      },
      {
        rule: '3',
        name: 'Header Back / X',
        short: 'Back',
        spec: 'primary · glass 44 circle',
        c: 'text',
        role: 'md',
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 'text')),
      },
      {
        rule: '3a',
        name: 'Header Done (check)',
        short: 'Done',
        spec: 'on-accent · accent-tinted glass 44 circle',
        c: 'onAccent',
        role: 'md',
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 44, ico(p, 'onAccent')),
      },
      {
        rule: '4',
        name: 'Folded title pill button',
        short: 'Pill',
        spec: 'primary · in the pill’s glass capsule',
        c: 'text',
        role: 'md',
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 4 }, ico(p, 'text', [40, 40])),
      },
      {
        rule: '4',
        name: 'Folded title pill button · prominent',
        short: 'Pill on',
        spec: 'accent · glass capsule',
        c: 'accent',
        role: 'md',
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 4 }, ico(p, 'accent', [40, 40])),
      },
      {
        rule: '4',
        name: 'Folded title pill · Profile',
        short: 'Pill profile',
        spec: 'primary · glass capsule',
        c: 'text',
        role: 'md',
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 6 }, ico(p, 'text', [36, 36])),
      },
      {
        rule: '4a',
        name: 'Folded pill’s Done',
        short: 'Pill done',
        spec: 'on-accent · solid accent 40 circle',
        c: 'onAccent',
        role: 'md',
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 4 }, circle(p, 'accent', 40, ico(p, 'onAccent'))),
      },
      {
        rule: '5',
        name: 'Screen title glyph · at rest',
        short: 'Title',
        spec: 'accent · background mesh',
        c: 'accent',
        role: 'xl',
        on: 'background',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 10 * p.z }}>
            {ico(p, 'accent')}
            {text(p, name(p), 34, 700, 'cabinet', 'text')}
          </span>
        ),
      },
      {
        rule: '5',
        name: 'Screen title glyph · compact header',
        short: 'Title small',
        spec: 'accent · background mesh',
        c: 'accent',
        role: 'lg',
        on: 'background',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 8 * p.z }}>
            {ico(p, 'accent')}
            {text(p, name(p), 22, 700, 'cabinet', 'text')}
          </span>
        ),
      },
      {
        rule: '5a',
        name: 'Title glyph inside the title pill',
        short: 'Pill title',
        spec: 'accent · glass capsule',
        c: 'accent',
        role: 'sm',
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 16, gap: 8 }, ico(p, 'accent'), text(p, name(p), 18, 700, 'cabinet', 'text')),
      },
      {
        rule: '6',
        name: 'System nav bar (ToolbarIcon)',
        short: 'Nav bar',
        spec: 'accent (system tint) · 32 × 44 frame on the bar’s glass',
        c: 'accent',
        role: 'md',
        on: 'glassbar',
        render: (p) => ico(p, 'accent', [32, 44]),
      },
    ],
  },
  {
    title: 'Panels & tiles',
    spots: [
      {
        rule: '7',
        name: 'Panel heading (Card)',
        short: 'Card head',
        spec: 'accent · panel surface',
        c: 'accent',
        role: 'md',
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 8 * p.z }}>
            {ico(p, 'accent')}
            {text(p, name(p), 19, 700, 'cabinet', 'text')}
          </span>
        ),
      },
      {
        rule: '7a',
        name: 'Card’s icon at the end of its title row',
        short: 'Card end',
        spec: 'accent · panel surface (e.g. the pen)',
        c: 'accent',
        role: 'sm',
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 14 * p.z }}>
            {text(p, 'Notes', 19, 700, 'cabinet', 'text')}
            {ico(p, 'accent', [36, 32])}
          </span>
        ),
      },
      {
        rule: '8',
        name: 'Discover tile',
        short: 'Tile',
        spec: 'accent · panel surface',
        c: 'accent',
        role: 'xl',
        on: 'background',
        render: (p) => tile(p, false),
      },
      {
        rule: '8',
        name: 'Discover tile · highlighted',
        short: 'Tile on',
        spec: 'accent · panel with an accent border at 35%',
        c: 'accent',
        role: 'xl',
        on: 'background',
        render: (p) => tile(p, true),
      },
      {
        rule: '8a',
        name: 'Tile’s history mark',
        short: 'History',
        spec: 'accent · panel surface',
        c: 'accent',
        role: 'xs',
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 5 * p.z }}>
            {ico(p, 'accent')}
            {text(p, '3 this week', 13, 500, 'switzer', 'muted')}
          </span>
        ),
      },
      {
        rule: '9',
        name: 'Log anything kind circle',
        short: 'Kind',
        spec: 'accent · glass 52 circle',
        c: 'accent',
        role: 'lg',
        on: 'background',
        render: (p) => circle(p, 'glass', 52, ico(p, 'accent')),
      },
      {
        rule: '9a',
        name: 'Log anything · chosen or filled',
        short: 'Kind on',
        spec: 'on-accent · accent-tinted glass 52 circle',
        c: 'onAccent',
        role: 'lg',
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 52, ico(p, 'onAccent')),
      },
      {
        rule: '15',
        name: 'Row icon · Profile and Activity rows',
        short: 'Row 15',
        spec: 'accent · panel surface',
        c: 'accent',
        role: 'sm',
        on: 'list',
        render: (p) => row(p),
      },
      {
        rule: '15',
        name: 'Row icon · choice rows',
        short: 'Row 16',
        spec: 'accent · panel surface',
        c: 'accent',
        role: 'sm',
        on: 'list',
        render: (p) => row(p),
      },
      {
        rule: '15',
        name: 'Row icon · Vitals groups',
        short: 'Row 17',
        spec: 'accent · panel surface',
        c: 'accent',
        role: 'sm',
        on: 'list',
        render: (p) => row(p),
      },
      {
        rule: '16',
        name: 'Compact group tile (Vitals, routine Add blocks)',
        short: 'Group tile',
        spec: 'accent · panel surface',
        c: 'accent',
        role: 'lg',
        on: 'panel',
        render: (p) => (
          <span className="pv-stack" style={{ gap: 6 * p.z, width: 72 * p.z }}>
            {ico(p, 'accent')}
            {text(p, name(p), 13, 600, 'switzer', 'text', { maxWidth: 72 * p.z, overflow: 'hidden', textOverflow: 'ellipsis' })}
          </span>
        ),
      },
      {
        rule: '17',
        name: 'Activity row control · select all',
        short: 'Select all',
        spec: 'accent · day circle',
        c: 'accent',
        role: 'sm',
        on: 'panel',
        render: (p) => circle(p, 'faint', 44, ico(p, 'accent')),
      },
      {
        rule: '17',
        name: 'Activity row control · calendar',
        short: 'Calendar',
        spec: 'accent · day circle',
        c: 'accent',
        role: 'sm',
        on: 'panel',
        render: (p) => circle(p, 'faint', 44, ico(p, 'accent')),
      },
      {
        rule: '19',
        name: 'Info bullet icon',
        short: 'Bullet',
        spec: 'accent · info sheet background',
        c: 'accent',
        role: 'sm',
        on: 'sheet',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 10 * p.z, alignItems: 'flex-start' }}>
            {ico(p, 'accent', [20, 20])}
            {text(p, 'Logged each morning', 15, 400, 'switzer', 'muted')}
          </span>
        ),
      },
    ],
  },
  {
    title: 'Buttons & chips',
    spots: [
      {
        rule: '10',
        name: 'Floating + (Activity)',
        short: 'Floating',
        spec: 'on-accent · accent-tinted glass 56 circle',
        c: 'onAccent',
        role: 'lg',
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 56, ico(p, 'onAccent')),
      },
      {
        rule: '10',
        name: 'Floating + · waiting workout',
        short: 'Floating •',
        spec: 'on-accent · accent glass 56 with a red dot',
        c: 'onAccent',
        role: 'lg',
        on: 'background',
        render: (p) => badge(p, circle(p, 'accentGlass', 56, ico(p, 'onAccent')), RED(p), 10, 4),
      },
      {
        rule: '11',
        name: 'ExpandingChip · off',
        short: 'Chip',
        spec: 'primary · glass 44 circle',
        c: 'text',
        role: 'lg',
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 'text')),
      },
      {
        rule: '11a',
        name: 'ExpandingChip · on',
        short: 'Chip on',
        spec: 'on-accent · accent-tinted glass capsule',
        c: 'onAccent',
        role: 'sm',
        on: 'background',
        render: (p) => box(p, 'accentGlass', { h: 44, px: 14, gap: 6 }, ico(p, 'onAccent'), text(p, name(p), 15, 500, 'switzer', 'onAccent')),
      },
      {
        rule: '12',
        name: 'LabelledChoiceChip · off',
        short: 'Choice',
        spec: 'primary · glass',
        c: 'text',
        role: 'sm',
        on: 'background',
        render: (p) => box(p, 'glass', { minH: 44, px: 14, py: 8, gap: 6 }, ico(p, 'text'), text(p, name(p), 15, 500, 'switzer', 'text')),
      },
      {
        rule: '12',
        name: 'LabelledChoiceChip · on',
        short: 'Choice on',
        spec: 'on-accent · accent-tinted glass',
        c: 'onAccent',
        role: 'sm',
        on: 'background',
        render: (p) => box(p, 'accentGlass', { minH: 44, px: 14, py: 8, gap: 6 }, ico(p, 'onAccent'), text(p, name(p), 15, 500, 'switzer', 'onAccent')),
      },
      {
        rule: '13',
        name: 'CircleIconButton',
        short: 'Circle',
        spec: 'accent (or a custom tint) · glass 44 circle',
        c: 'accent',
        role: 'md',
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 'accent')),
      },
      {
        rule: '13',
        name: 'CircleIconButton · prominent',
        short: 'Circle on',
        spec: 'on-accent · accent-tinted glass 44 circle',
        c: 'onAccent',
        role: 'md',
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 44, ico(p, 'onAccent')),
      },
      {
        rule: '14',
        name: 'Search’s keyboard-down (lib.unfocus)',
        short: 'Keyboard',
        spec: 'primary · glass 44 circle',
        c: 'text',
        role: 'sm',
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 'text')),
      },
      {
        rule: '18',
        name: 'Stat pill icon',
        short: 'Stat',
        spec: 'primary · glass capsule',
        c: 'text',
        role: 'xs',
        on: 'background',
        render: (p) => box(p, 'glass', { px: 12, py: 8, gap: 6 }, ico(p, 'text'), text(p, '128', 17, 700, 'cabinet', 'text')),
      },
      {
        rule: '18',
        name: 'Stat pill icon · highlighted',
        short: 'Stat on',
        spec: 'accent · glass capsule',
        c: 'accent',
        role: 'xs',
        on: 'background',
        render: (p) => box(p, 'glass', { px: 12, py: 8, gap: 6 }, ico(p, 'accent'), text(p, '128', 17, 700, 'cabinet', 'text')),
      },
    ],
  },
  {
    title: 'Marks & system',
    spots: [
      {
        rule: '20',
        name: 'Small mark · Home check-in tick',
        short: 'Tick',
        spec: 'on-accent · on an accent circle',
        c: 'onAccent',
        role: 'xs',
        on: 'panel',
        render: (p) => circle(p, 'accent', 22, ico(p, 'onAccent')),
      },
      {
        rule: '20',
        name: 'Small mark · ✕, ? and comparison signs',
        short: 'Mark',
        spec: 'muted',
        c: 'muted',
        role: 'xs',
        on: 'panel',
        render: (p) => ico(p, 'muted'),
      },
      {
        rule: '20',
        name: 'Small mark · out-of-range ↑↓',
        short: 'Out of range',
        spec: 'warning',
        c: 'warning',
        role: 'xs',
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 3 * p.z }}>
            {ico(p, 'warning')}
            {text(p, '142', 15, 600, 'switzer', 'text')}
          </span>
        ),
      },
      {
        rule: '21',
        name: 'Trophy pennant icon',
        short: 'Pennant',
        spec: 'white · in a white 18% circle on the group’s banner colour (fixed palette)',
        c: 'white',
        role: 'xs',
        on: 'background',
        render: (p) => pennant(p, 30, 64),
      },
      {
        rule: '21',
        name: 'Trophy pennant · large tile',
        short: 'Pennant L',
        spec: 'white · white 18% circle on the banner colour',
        c: 'white',
        role: 'md',
        on: 'background',
        render: (p) => pennant(p, 40, 84),
      },
      {
        rule: '22',
        name: 'Menu and swipe actions (menuIcon)',
        short: 'Menu',
        spec: 'system menu size · system label colour · system menu',
        c: 'text',
        role: 'sm',
        on: 'background',
        render: (p) => menu(p, 'text', name(p)),
      },
      {
        rule: '22',
        name: 'Menu · destructive item',
        short: 'Menu delete',
        spec: 'system menu size · system red',
        c: 'danger',
        role: 'sm',
        on: 'background',
        render: (p) => menu(p, 'danger', 'Delete'),
      },
      {
        rule: '23',
        name: 'Label(_:icon:) / Button(_:icon:)',
        short: 'Label',
        spec: 'accent · wherever it’s placed',
        c: 'accent',
        role: 'sm',
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 6 * p.z }}>
            {ico(p, 'accent')}
            {text(p, name(p), 17, 400, 'switzer', 'accent')}
          </span>
        ),
      },
      {
        rule: '24',
        name: 'Number pad delete-arrow',
        short: 'Num pad',
        spec: 'accent · iOS keyboard panel',
        c: 'accent',
        role: 'lg',
        on: 'background',
        render: (p) => (
          <span className="pv-keypad" style={{ padding: 6 * p.z, borderRadius: R(p, 10) }}>
            <span className="pv-key" style={{ width: 118 * p.z, height: 46 * p.z, borderRadius: R(p, 6) }}>
              {ico(p, 'accent')}
            </span>
          </span>
        ),
      },
    ],
  },
]

function tile(p: P, on: boolean) {
  const z = p.z
  return (
    <span
      className="pv-tile"
      style={{
        width: 164 * z,
        height: 136 * z,
        padding: 16 * z,
        borderRadius: R(p, 24),
        ...(on ? { boxShadow: `inset 0 0 0 ${1.5 * z}px color-mix(in srgb, ${p.look.accent} 35%, transparent)` } : {}),
      }}
    >
      {ico(p, 'accent', [27, 30])}
      <span className="pv-tile-foot" style={{ gap: 4 * z }}>
        {text(p, name(p), 20, 700, 'cabinet', 'text')}
        {text(p, '3 this week', 15, 500, 'switzer', 'muted')}
      </span>
    </span>
  )
}

function row(p: P) {
  return (
    <span className="pv-line" style={{ gap: 12 * p.z, minHeight: 48 * p.z }}>
      {ico(p, 'accent', [24, 24])}
      {text(p, name(p), 16, 500, 'switzer', 'text', { flex: 1 })}
      {chevron(p, 13, 'faint')}
    </span>
  )
}

/** The trophy banner colours are a fixed palette, not the theme. */
const BANNER = '#A14C06'

function pennant(p: P, ring: number, size: number) {
  const z = p.z
  return (
    <span className="pv-banner" style={{ width: size * z, height: size * z, borderRadius: R(p, 14), background: BANNER }}>
      <span className="pv-ring" style={{ width: ring * z, height: ring * z }}>
        {ico(p, 'white')}
      </span>
    </span>
  )
}

function menu(p: P, c: ColorKey, label: string) {
  const z = p.z
  return (
    <span className="pv-menu fill-menu" style={{ width: 200 * z, padding: `${11 * z}px ${16 * z}px`, borderRadius: R(p, 13), gap: 10 * z }}>
      {text(p, label, 17, 400, 'switzer', c, { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' })}
      {ico(p, c, [22, 22])}
    </span>
  )
}

/** The surface a place sits on: straight on the page, or on a panel, sheet, glass bar or list. */
export function Surf({ on, z, children }: { on: Surface; z: number; children: ReactNode }) {
  if (on === 'background') return <>{children}</>
  const cls = on === 'glassbar' ? 'pv-surf glassbar fill-glass' : `pv-surf ${on}`
  return (
    <span className={cls} style={on === 'list' ? { width: 200 * z } : undefined}>
      {children}
    </span>
  )
}
