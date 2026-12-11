import type { CSSProperties, ReactNode } from 'react'
import type { Icon } from './core/model'
import { Glyph } from './ProofStrip'
import { boostFor, colorOf, drawingFor, type ColorKey, type Drawing, type Theme } from './previewTheme'

/**
 * Every place a library icon sits in the app, one per rule in the icon rules table, drawn
 * to its spec (size, frame, surface, colour). Weights (semibold, bold) are listed but not
 * applied: the icons are drawn at one stroke weight.
 */

/** `d` is the drawing the place uses: 24 (enlarged 1.15×) or 16. */
export type P = { icon: Icon; theme: Theme; z: number; d: Drawing }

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
  /** The icon's size in points. */
  pt: number
  drawing: Drawing
  on: Surface
  render: (p: P) => ReactNode
}

export type Section = { title: string; note?: string; spots: Spot[] }

type Fill = 'glass' | 'accentGlass' | 'accent' | 'faint'

const FONT = {
  switzer: "'Switzer', -apple-system, BlinkMacSystemFont, sans-serif",
  cabinet: "'Cabinet Grotesk', 'Bricolage Grotesque Variable', -apple-system, sans-serif",
}

const name = (p: P) => p.icon.name || 'Untitled'

/** The icon at `pt` points in a `frame`, drawn from the place's drawing with its boost. */
function ico(p: P, pt: number, c: ColorKey, frame?: [number, number], style?: CSSProperties) {
  const [w, h] = frame ?? [pt, pt]
  const shown = pt * boostFor(p.icon, p.d)
  return (
    <span className="pv-icon" style={{ width: w * p.z, height: h * p.z, color: colorOf(c, p.theme), ...style }}>
      <Glyph icon={p.icon} size={drawingFor(p.icon, p.d, shown)} display={shown * p.z} />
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
        borderRadius: o.round !== undefined ? o.round * z : 999,
        ...o.style,
      }}
    >
      {children}
    </span>
  )
}

const circle = (p: P, fill: Fill, d: number, child: ReactNode) => box(p, fill, { h: d, w: d }, child)

function text(p: P, s: string, size: number, weight: number, font: keyof typeof FONT, c: ColorKey, style?: CSSProperties) {
  return (
    <span className="pv-text" style={{ font: `${weight} ${size * p.z}px/1.1 ${FONT[font]}`, color: colorOf(c, p.theme), ...style }}>
      {s}
    </span>
  )
}

function chevron(p: P, pt: number, c: ColorKey) {
  return (
    <svg className="pv-chev" width={pt * 0.55 * p.z} height={pt * p.z} viewBox="0 0 6 11" aria-hidden="true">
      <path d="M1 1l4 4.5L1 10" fill="none" stroke={colorOf(c, p.theme)} strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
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

const RED = (p: P) => colorOf('systemRed', p.theme)

export const SECTIONS: Section[] = [
  {
    title: 'Bars & headers',
    spots: [
      {
        rule: '1',
        name: 'Tab bar · selected',
        short: 'Tab on',
        spec: '24 drawing · 19.4 pt (17 × 1.14) regular · accent · system glass tab bar',
        c: 'accent',
        pt: 19.4,
        drawing: 24,
        on: 'glassbar',
        render: (p) => ico(p, 19.4, 'accent', [56, 44]),
      },
      {
        rule: '1',
        name: 'Tab bar · not selected',
        short: 'Tab',
        spec: '24 drawing · 19.4 pt regular · system gray',
        c: 'grey',
        pt: 19.4,
        drawing: 24,
        on: 'glassbar',
        render: (p) => ico(p, 19.4, 'grey', [56, 44]),
      },
      {
        rule: '2',
        name: 'Header circle button',
        short: 'Header',
        spec: '24 drawing · 18 pt semibold · primary · glass 44 circle',
        c: 'primary',
        pt: 18,
        drawing: 24,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 18, 'primary')),
      },
      {
        rule: '2',
        name: 'Header circle button · Profile',
        short: 'Profile',
        spec: '24 drawing · 21 pt semibold · primary · glass 44 circle',
        c: 'primary',
        pt: 21,
        drawing: 24,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 21, 'primary')),
      },
      {
        rule: '2a',
        name: 'Header button · prominent action',
        short: 'Header on',
        spec: '24 drawing · 18 pt bold · on-accent · accent-tinted glass 44 circle · badge dot on-accent',
        c: 'onAccent',
        pt: 18,
        drawing: 24,
        on: 'background',
        render: (p) => badge(p, circle(p, 'accentGlass', 44, ico(p, 18, 'onAccent')), colorOf('onAccent', p.theme)),
      },
      {
        rule: '2b',
        name: 'Header badge dot (not prominent)',
        short: 'Badge',
        spec: '24 drawing · 18 pt primary · 8 pt accent dot on the glass circle',
        c: 'primary',
        pt: 18,
        drawing: 24,
        on: 'background',
        render: (p) => badge(p, circle(p, 'glass', 44, ico(p, 18, 'primary')), colorOf('accent', p.theme)),
      },
      {
        rule: '3',
        name: 'Header Back / X',
        short: 'Back',
        spec: '24 drawing · 18 pt semibold · primary · glass 44 circle',
        c: 'primary',
        pt: 18,
        drawing: 24,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 18, 'primary')),
      },
      {
        rule: '3a',
        name: 'Header Done (check)',
        short: 'Done',
        spec: '24 drawing · 18 pt semibold · on-accent · accent-tinted glass 44 circle',
        c: 'onAccent',
        pt: 18,
        drawing: 24,
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 44, ico(p, 18, 'onAccent')),
      },
      {
        rule: '4',
        name: 'Folded title pill button',
        short: 'Pill',
        spec: '24 drawing · 16 pt semibold · primary · in the pill’s glass capsule',
        c: 'primary',
        pt: 16,
        drawing: 24,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 4 }, ico(p, 16, 'primary', [40, 40])),
      },
      {
        rule: '4',
        name: 'Folded title pill button · prominent',
        short: 'Pill on',
        spec: '24 drawing · 16 pt semibold · accent · glass capsule',
        c: 'accent',
        pt: 16,
        drawing: 24,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 4 }, ico(p, 16, 'accent', [40, 40])),
      },
      {
        rule: '4',
        name: 'Folded title pill · Profile',
        short: 'Pill profile',
        spec: '24 drawing · 19 pt semibold · primary · glass capsule',
        c: 'primary',
        pt: 19,
        drawing: 24,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 6 }, ico(p, 19, 'primary', [36, 36])),
      },
      {
        rule: '4a',
        name: 'Folded pill’s Done',
        short: 'Pill done',
        spec: '24 drawing · 16 pt · on-accent · solid accent 40 circle',
        c: 'onAccent',
        pt: 16,
        drawing: 24,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 4 }, circle(p, 'accent', 40, ico(p, 16, 'onAccent'))),
      },
      {
        rule: '5',
        name: 'Screen title glyph · at rest',
        short: 'Title',
        spec: '24 drawing · 26 pt beside the 34 pt title · accent · background mesh',
        c: 'accent',
        pt: 26,
        drawing: 24,
        on: 'background',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 10 * p.z }}>
            {ico(p, 26, 'accent')}
            {text(p, name(p), 34, 700, 'cabinet', 'primary')}
          </span>
        ),
      },
      {
        rule: '5',
        name: 'Screen title glyph · compact header',
        short: 'Title small',
        spec: '24 drawing · 20 pt · accent · background mesh',
        c: 'accent',
        pt: 20,
        drawing: 24,
        on: 'background',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 8 * p.z }}>
            {ico(p, 20, 'accent')}
            {text(p, name(p), 22, 700, 'cabinet', 'primary')}
          </span>
        ),
      },
      {
        rule: '5a',
        name: 'Title glyph inside the title pill',
        short: 'Pill title',
        spec: '16 drawing · 15 pt semibold · accent · glass capsule',
        c: 'accent',
        pt: 15,
        drawing: 16,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 16, gap: 8 }, ico(p, 15, 'accent'), text(p, name(p), 18, 700, 'cabinet', 'primary')),
      },
      {
        rule: '6',
        name: 'System nav bar (ToolbarIcon)',
        short: 'Nav bar',
        spec: '24 drawing · 17 pt semibold · accent (system tint) · 32 × 44 frame on the bar’s glass',
        c: 'accent',
        pt: 17,
        drawing: 24,
        on: 'glassbar',
        render: (p) => ico(p, 17, 'accent', [32, 44]),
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
        spec: '24 drawing · 17.25 pt semibold (CardMetrics.headingIcon) · accent · panel surface',
        c: 'accent',
        pt: 17.25,
        drawing: 24,
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 8 * p.z }}>
            {ico(p, 17.25, 'accent')}
            {text(p, name(p), 19, 700, 'cabinet', 'primary')}
          </span>
        ),
      },
      {
        rule: '7a',
        name: 'Card’s icon at the end of its title row',
        short: 'Card end',
        spec: '16 drawing · 16 pt semibold · accent · panel surface (e.g. the pen)',
        c: 'accent',
        pt: 16,
        drawing: 16,
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 14 * p.z }}>
            {text(p, 'Notes', 19, 700, 'cabinet', 'primary')}
            {ico(p, 16, 'accent', [36, 32])}
          </span>
        ),
      },
      {
        rule: '8',
        name: 'Discover tile',
        short: 'Tile',
        spec: '24 drawing · 26.5 pt medium · accent · panel surface',
        c: 'accent',
        pt: 26.5,
        drawing: 24,
        on: 'background',
        render: (p) => tile(p, false),
      },
      {
        rule: '8',
        name: 'Discover tile · highlighted',
        short: 'Tile on',
        spec: '24 drawing · 26.5 pt medium · accent · panel with an accent border at 35%',
        c: 'accent',
        pt: 26.5,
        drawing: 24,
        on: 'background',
        render: (p) => tile(p, true),
      },
      {
        rule: '8a',
        name: 'Tile’s history mark',
        short: 'History',
        spec: '16 drawing · 12 pt (.small) · accent · panel surface',
        c: 'accent',
        pt: 12,
        drawing: 16,
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 5 * p.z }}>
            {ico(p, 12, 'accent')}
            {text(p, '3 this week', 13, 500, 'switzer', 'secondary')}
          </span>
        ),
      },
      {
        rule: '9',
        name: 'Log anything kind circle',
        short: 'Kind',
        spec: '24 drawing · 22 pt semibold · accent · glass 52 circle',
        c: 'accent',
        pt: 22,
        drawing: 24,
        on: 'background',
        render: (p) => circle(p, 'glass', 52, ico(p, 22, 'accent')),
      },
      {
        rule: '9a',
        name: 'Log anything · chosen or filled',
        short: 'Kind on',
        spec: '24 drawing · 22 pt · on-accent · accent-tinted glass 52 circle',
        c: 'onAccent',
        pt: 22,
        drawing: 24,
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 52, ico(p, 22, 'onAccent')),
      },
      {
        rule: '15',
        name: 'Row icon · Profile and Activity rows',
        short: 'Row 15',
        spec: '16 drawing · 15 pt semibold · accent · panel surface',
        c: 'accent',
        pt: 15,
        drawing: 16,
        on: 'list',
        render: (p) => row(p, 15),
      },
      {
        rule: '15',
        name: 'Row icon · choice rows',
        short: 'Row 16',
        spec: '16 drawing · 16 pt semibold · accent · panel surface',
        c: 'accent',
        pt: 16,
        drawing: 16,
        on: 'list',
        render: (p) => row(p, 16),
      },
      {
        rule: '15',
        name: 'Row icon · Vitals groups',
        short: 'Row 17',
        spec: '16 drawing · 17 pt semibold · accent · panel surface',
        c: 'accent',
        pt: 17,
        drawing: 16,
        on: 'list',
        render: (p) => row(p, 17),
      },
      {
        rule: '16',
        name: 'Compact group tile (Vitals, routine Add blocks)',
        short: 'Group tile',
        spec: '16 drawing · 22 pt semibold · accent · panel surface',
        c: 'accent',
        pt: 22,
        drawing: 16,
        on: 'panel',
        render: (p) => (
          <span className="pv-stack" style={{ gap: 6 * p.z, width: 72 * p.z }}>
            {ico(p, 22, 'accent')}
            {text(p, name(p), 13, 600, 'switzer', 'primary', { maxWidth: 72 * p.z, overflow: 'hidden', textOverflow: 'ellipsis' })}
          </span>
        ),
      },
      {
        rule: '17',
        name: 'Activity row control · select all',
        short: 'Select all',
        spec: '16 drawing · 16.5 pt semibold · accent · day circle',
        c: 'accent',
        pt: 16.5,
        drawing: 16,
        on: 'panel',
        render: (p) => circle(p, 'faint', 44, ico(p, 16.5, 'accent')),
      },
      {
        rule: '17',
        name: 'Activity row control · calendar',
        short: 'Calendar',
        spec: '16 drawing · 17.5 pt semibold · accent · day circle',
        c: 'accent',
        pt: 17.5,
        drawing: 16,
        on: 'panel',
        render: (p) => circle(p, 'faint', 44, ico(p, 17.5, 'accent')),
      },
      {
        rule: '19',
        name: 'Info bullet icon',
        short: 'Bullet',
        spec: '16 drawing · 14 pt semibold · accent · info sheet background',
        c: 'accent',
        pt: 14,
        drawing: 16,
        on: 'sheet',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 10 * p.z, alignItems: 'flex-start' }}>
            {ico(p, 14, 'accent', [20, 20])}
            {text(p, 'Logged each morning', 15, 400, 'switzer', 'secondary')}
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
        spec: '16 drawing · 22 pt semibold · on-accent · accent-tinted glass 56 circle',
        c: 'onAccent',
        pt: 22,
        drawing: 16,
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 56, ico(p, 22, 'onAccent')),
      },
      {
        rule: '10',
        name: 'Floating + · waiting workout',
        short: 'Floating •',
        spec: '16 drawing · 22 pt · on-accent · accent glass 56 with a red dot',
        c: 'onAccent',
        pt: 22,
        drawing: 16,
        on: 'background',
        render: (p) => badge(p, circle(p, 'accentGlass', 56, ico(p, 22, 'onAccent')), RED(p), 10, 4),
      },
      {
        rule: '11',
        name: 'ExpandingChip · off',
        short: 'Chip',
        spec: '16 drawing · 22 pt semibold · primary · glass 44 circle',
        c: 'primary',
        pt: 22,
        drawing: 16,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 22, 'primary')),
      },
      {
        rule: '11a',
        name: 'ExpandingChip · on',
        short: 'Chip on',
        spec: '16 drawing · 16 pt semibold, with its name · on-accent · accent-tinted glass capsule',
        c: 'onAccent',
        pt: 16,
        drawing: 16,
        on: 'background',
        render: (p) => box(p, 'accentGlass', { h: 44, px: 14, gap: 6 }, ico(p, 16, 'onAccent'), text(p, name(p), 15, 500, 'switzer', 'onAccent')),
      },
      {
        rule: '12',
        name: 'LabelledChoiceChip · off',
        short: 'Choice',
        spec: '16 drawing · 16 pt semibold · primary · glass',
        c: 'primary',
        pt: 16,
        drawing: 16,
        on: 'background',
        render: (p) => box(p, 'glass', { minH: 44, px: 14, py: 8, gap: 6 }, ico(p, 16, 'primary'), text(p, name(p), 15, 500, 'switzer', 'primary')),
      },
      {
        rule: '12',
        name: 'LabelledChoiceChip · on',
        short: 'Choice on',
        spec: '16 drawing · 16 pt semibold · on-accent · accent-tinted glass',
        c: 'onAccent',
        pt: 16,
        drawing: 16,
        on: 'background',
        render: (p) => box(p, 'accentGlass', { minH: 44, px: 14, py: 8, gap: 6 }, ico(p, 16, 'onAccent'), text(p, name(p), 15, 500, 'switzer', 'onAccent')),
      },
      {
        rule: '13',
        name: 'CircleIconButton',
        short: 'Circle',
        spec: '16 drawing · 18 pt semibold · accent (or a custom tint) · glass 44 circle',
        c: 'accent',
        pt: 18,
        drawing: 16,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 18, 'accent')),
      },
      {
        rule: '13',
        name: 'CircleIconButton · prominent',
        short: 'Circle on',
        spec: '16 drawing · 18 pt semibold · on-accent · accent-tinted glass 44 circle',
        c: 'onAccent',
        pt: 18,
        drawing: 16,
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 44, ico(p, 18, 'onAccent')),
      },
      {
        rule: '14',
        name: 'Search’s keyboard-down (lib.unfocus)',
        short: 'Keyboard',
        spec: '16 drawing · 17 pt semibold · primary · glass 44 circle',
        c: 'primary',
        pt: 17,
        drawing: 16,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 17, 'primary')),
      },
      {
        rule: '18',
        name: 'Stat pill icon',
        short: 'Stat',
        spec: '16 drawing · 12 pt bold · primary · glass capsule',
        c: 'primary',
        pt: 12,
        drawing: 16,
        on: 'background',
        render: (p) => box(p, 'glass', { px: 12, py: 8, gap: 6 }, ico(p, 12, 'primary'), text(p, '128', 17, 700, 'cabinet', 'primary')),
      },
      {
        rule: '18',
        name: 'Stat pill icon · highlighted',
        short: 'Stat on',
        spec: '16 drawing · 12 pt bold · accent · glass capsule',
        c: 'accent',
        pt: 12,
        drawing: 16,
        on: 'background',
        render: (p) => box(p, 'glass', { px: 12, py: 8, gap: 6 }, ico(p, 12, 'accent'), text(p, '128', 17, 700, 'cabinet', 'primary')),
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
        spec: '16 drawing · 11 pt heavy · on-accent · on an accent circle',
        c: 'onAccent',
        pt: 11,
        drawing: 16,
        on: 'panel',
        render: (p) => circle(p, 'accent', 22, ico(p, 11, 'onAccent')),
      },
      {
        rule: '20',
        name: 'Small mark · ✕, ? and comparison signs',
        short: 'Mark',
        spec: '16 drawing · 10 pt bold · secondary',
        c: 'secondary',
        pt: 10,
        drawing: 16,
        on: 'panel',
        render: (p) => ico(p, 10, 'secondary'),
      },
      {
        rule: '20',
        name: 'Small mark · out-of-range ↑↓',
        short: 'Out of range',
        spec: '16 drawing · 9 pt heavy · amber',
        c: 'amber',
        pt: 9,
        drawing: 16,
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 3 * p.z }}>
            {ico(p, 9, 'amber')}
            {text(p, '142', 15, 600, 'switzer', 'primary')}
          </span>
        ),
      },
      {
        rule: '21',
        name: 'Trophy pennant icon',
        short: 'Pennant',
        spec: '16 drawing · 13 pt semibold · white · in a white 18% circle on the group’s banner colour (fixed palette)',
        c: 'white',
        pt: 13,
        drawing: 16,
        on: 'background',
        render: (p) => pennant(p, 13, 30, 64),
      },
      {
        rule: '21',
        name: 'Trophy pennant · large tile',
        short: 'Pennant L',
        spec: '16 drawing · 18 pt semibold · white · white 18% circle on the banner colour',
        c: 'white',
        pt: 18,
        drawing: 16,
        on: 'background',
        render: (p) => pennant(p, 18, 40, 84),
      },
      {
        rule: '22',
        name: 'Menu and swipe actions (menuIcon)',
        short: 'Menu',
        spec: '16 drawing · system menu size · system label colour · system menu',
        c: 'primary',
        pt: 17,
        drawing: 16,
        on: 'background',
        render: (p) => menu(p, 'primary', name(p)),
      },
      {
        rule: '22',
        name: 'Menu · destructive item',
        short: 'Menu delete',
        spec: '16 drawing · system menu size · system red',
        c: 'systemRed',
        pt: 17,
        drawing: 16,
        on: 'background',
        render: (p) => menu(p, 'systemRed', 'Delete'),
      },
      {
        rule: '23',
        name: 'Label(_:icon:) / Button(_:icon:)',
        short: 'Label',
        spec: '16 drawing · follows the text size (17 pt body here) · accent · wherever it’s placed',
        c: 'accent',
        pt: 17,
        drawing: 16,
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 6 * p.z }}>
            {ico(p, 17, 'accent')}
            {text(p, name(p), 17, 400, 'switzer', 'accent')}
          </span>
        ),
      },
      {
        rule: '24',
        name: 'Number pad delete-arrow',
        short: 'Num pad',
        spec: '16 drawing · key size (≈ 22 pt) · accent · iOS keyboard panel',
        c: 'accent',
        pt: 22,
        drawing: 16,
        on: 'background',
        render: (p) => (
          <span className="pv-keypad" style={{ padding: 6 * p.z, borderRadius: 10 * p.z }}>
            <span className="pv-key" style={{ width: 118 * p.z, height: 46 * p.z, borderRadius: 6 * p.z }}>
              {ico(p, 22, 'accent')}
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
        borderRadius: 24 * z,
        ...(on ? { boxShadow: `inset 0 0 0 ${1.5 * z}px color-mix(in srgb, ${p.theme.accent} 35%, transparent)` } : {}),
      }}
    >
      {ico(p, 26.5, 'accent', [27, 30])}
      <span className="pv-tile-foot" style={{ gap: 4 * z }}>
        {text(p, name(p), 20, 700, 'cabinet', 'primary')}
        {text(p, '3 this week', 15, 500, 'switzer', 'secondary')}
      </span>
    </span>
  )
}

function row(p: P, pt: number) {
  return (
    <span className="pv-line" style={{ gap: 12 * p.z, minHeight: 48 * p.z }}>
      {ico(p, pt, 'accent', [24, 24])}
      {text(p, name(p), 16, 500, 'switzer', 'primary', { flex: 1 })}
      {chevron(p, 13, 'tertiary')}
    </span>
  )
}

/** The trophy banner colours are a fixed palette, not the theme. */
const BANNER = '#A14C06'

function pennant(p: P, pt: number, ring: number, size: number) {
  const z = p.z
  return (
    <span className="pv-banner" style={{ width: size * z, height: size * z, borderRadius: 14 * z, background: BANNER }}>
      <span className="pv-ring" style={{ width: ring * z, height: ring * z }}>
        {ico(p, pt, 'white')}
      </span>
    </span>
  )
}

function menu(p: P, c: ColorKey, label: string) {
  const z = p.z
  return (
    <span className="pv-menu fill-menu" style={{ width: 200 * z, padding: `${11 * z}px ${16 * z}px`, borderRadius: 13 * z, gap: 10 * z }}>
      {text(p, label, 17, 400, 'switzer', c, { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' })}
      {ico(p, 17, c, [22, 22])}
    </span>
  )
}
