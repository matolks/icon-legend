import type { CSSProperties, ReactNode } from 'react'
import type { Icon } from './model'
import { Glyph } from './ProofStrip'
import { colorOf, nearest, type ColorKey, type Theme } from './previewTheme'

/**
 * The app's main controls, drawn to their spec (size, frame, surface, colour) so
 * every icon can be seen in each one. Weights (semibold, bold) are listed but not
 * applied: the icons are drawn at one stroke weight.
 */

export type P = { icon: Icon; theme: Theme; z: number }

/** `background` sits straight on the mesh; `glassbar` puts the whole strip on one glass bar; `list` stacks rows inside one panel. */
export type Surface = 'background' | 'panel' | 'sheet' | 'glassbar' | 'list'

export type Spot = {
  name: string
  spec: string
  /** The icon's colour, which the colour filter keys on. */
  c: ColorKey
  /** The icon's size in points, used to report which master it scales from. */
  pt: number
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

function ico(p: P, pt: number, c: ColorKey, frame?: [number, number], style?: CSSProperties) {
  const [w, h] = frame ?? [pt, pt]
  return (
    <span className="pv-icon" style={{ width: w * p.z, height: h * p.z, color: colorOf(c, p.theme), ...style }}>
      <Glyph icon={p.icon} size={nearest(p.icon, pt)} display={pt * p.z} />
    </span>
  )
}

type BoxOpts = { h?: number; minH?: number; w?: number; px?: number; py?: number; gap?: number; round?: number }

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

/** A pager letter: the icon in its frame with an accent dot under it when on. */
function pager(p: P, pt: number, c: ColorKey, frame: [number, number], dot: number) {
  const z = p.z
  return (
    <span className="pv-icon pv-pager" style={{ width: frame[0] * z, height: frame[1] * z, gap: 3 * z }}>
      {ico(p, pt, c)}
      <i style={{ width: dot * z, height: dot * z, background: dot ? colorOf('accent', p.theme) : 'transparent' }} />
    </span>
  )
}

export const SECTIONS: Section[] = [
  {
    title: 'Chips',
    spots: [
      {
        name: 'Expanding chip · off',
        spec: '16 pt semibold · 20 pt slot · 44 glass circle',
        c: 'primary',
        pt: 16,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 16, 'primary', [20, 20])),
      },
      {
        name: 'Expanding chip · on',
        spec: '16 pt · 44 tall capsule, 14 side padding · Switzer Medium 15',
        c: 'onAccent',
        pt: 16,
        on: 'background',
        render: (p) => box(p, 'accentGlass', { h: 44, px: 14, gap: 6 }, ico(p, 16, 'onAccent', [20, 20]), text(p, name(p), 15, 500, 'switzer', 'onAccent')),
      },
      {
        name: 'Labelled choice chip · off',
        spec: '16 pt semibold · capsule ≥ 44 tall, 14 × 8 padding',
        c: 'primary',
        pt: 16,
        on: 'background',
        render: (p) => box(p, 'glass', { minH: 44, px: 14, py: 8, gap: 6 }, ico(p, 16, 'primary'), text(p, name(p), 15, 500, 'switzer', 'primary')),
      },
      {
        name: 'Labelled choice chip · on',
        spec: '16 pt semibold · accent-tinted glass',
        c: 'onAccent',
        pt: 16,
        on: 'background',
        render: (p) => box(p, 'accentGlass', { minH: 44, px: 14, py: 8, gap: 6 }, ico(p, 16, 'onAccent'), text(p, name(p), 15, 500, 'switzer', 'onAccent')),
      },
    ],
  },
  {
    title: 'Pills',
    spots: [
      {
        name: 'Folded title pill · back / close',
        spec: '16 pt semibold · 40 × 40 frame · glass capsule 48 tall',
        c: 'primary',
        pt: 16,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, py: 4, px: 4 }, ico(p, 16, 'primary', [40, 40])),
      },
      {
        name: 'Folded title pill · done',
        spec: '16 pt semibold · solid accent circle 40',
        c: 'onAccent',
        pt: 16,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, py: 4, px: 4 }, circle(p, 'accent', 40, ico(p, 16, 'onAccent'))),
      },
      {
        name: 'Folded title pill · screen glyph',
        spec: '15 pt semibold, accent · Cabinet Grotesk Bold 18 title',
        c: 'accent',
        pt: 15,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 16, gap: 8 }, ico(p, 15, 'accent'), text(p, name(p), 18, 700, 'cabinet', 'primary')),
      },
      {
        name: 'Folded title pill · actions, ⋯',
        spec: '16 pt semibold, accent · 44 × 44 (⋯ is 36 × 36)',
        c: 'accent',
        pt: 16,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 2 }, ico(p, 16, 'accent', [44, 44])),
      },
      {
        name: 'Folded title pill · profile',
        spec: '19 pt semibold, accent · 36 × 36',
        c: 'accent',
        pt: 19,
        on: 'background',
        render: (p) => box(p, 'glass', { h: 48, px: 6 }, ico(p, 19, 'accent', [36, 36])),
      },
      {
        name: 'History measure pill',
        spec: '15 pt accent · Cabinet Bold 19 · 12 pt chevron, secondary · on the panel',
        c: 'accent',
        pt: 15,
        on: 'panel',
        render: (p) =>
          box(p, 'glass', { minH: 40, px: 14, py: 6, gap: 8 }, ico(p, 15, 'accent'), text(p, name(p), 19, 700, 'cabinet', 'primary'), chevron(p, 12, 'secondary')),
      },
      {
        name: 'Eyebrow pill',
        spec: '≈ 12 pt, accent · Switzer Semibold 12 caps · 12 × 7 padding',
        c: 'accent',
        pt: 12,
        on: 'background',
        render: (p) =>
          box(p, 'glass', { px: 12, py: 7, gap: 6 }, ico(p, 12, 'accent'), text(p, name(p).toUpperCase(), 12, 600, 'switzer', 'accent', { letterSpacing: 1.3 * p.z })),
      },
      {
        name: 'Stat pill',
        spec: '12 pt bold, primary · Cabinet Bold 17 number · 12 × 8 padding',
        c: 'primary',
        pt: 12,
        on: 'background',
        render: (p) => box(p, 'glass', { px: 12, py: 8, gap: 6 }, ico(p, 12, 'primary'), text(p, '24', 17, 700, 'cabinet', 'primary')),
      },
      {
        name: 'Stat pill · highlighted',
        spec: '12 pt bold, accent',
        c: 'accent',
        pt: 12,
        on: 'background',
        render: (p) => box(p, 'glass', { px: 12, py: 8, gap: 6 }, ico(p, 12, 'accent'), text(p, '24', 17, 700, 'cabinet', 'accent')),
      },
    ],
  },
  {
    title: 'Navigation',
    spots: [
      {
        name: 'Header button · plain',
        spec: '18 pt semibold, primary · 44 glass circle',
        c: 'primary',
        pt: 18,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 18, 'primary')),
      },
      {
        name: 'Header button · prominent / done',
        spec: '18 pt, on-accent · 44 accent glass',
        c: 'onAccent',
        pt: 18,
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 44, ico(p, 18, 'onAccent')),
      },
      {
        name: 'Header profile',
        spec: '21 pt semibold, primary · 44 glass circle',
        c: 'primary',
        pt: 21,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 21, 'primary')),
      },
      {
        name: 'Round action button · plain',
        spec: '18 pt semibold, accent · 44 glass circle',
        c: 'accent',
        pt: 18,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 18, 'accent')),
      },
      {
        name: 'Round action button · prominent',
        spec: '18 pt, on-accent · 44 accent glass',
        c: 'onAccent',
        pt: 18,
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 44, ico(p, 18, 'onAccent')),
      },
      {
        name: 'Keyboard-down',
        spec: '17 pt semibold, primary · 44 glass circle',
        c: 'primary',
        pt: 17,
        on: 'background',
        render: (p) => circle(p, 'glass', 44, ico(p, 17, 'primary')),
      },
      {
        name: 'Floating +',
        spec: '22 pt semibold, on-accent · 56 accent glass',
        c: 'onAccent',
        pt: 22,
        on: 'background',
        render: (p) => circle(p, 'accentGlass', 56, ico(p, 22, 'onAccent')),
      },
      {
        name: 'Tab bar · selected',
        spec: '≈ 26 pt, set by iOS (25–28) · accent · iOS glass bar · used for bp.home.fill and bp.activity',
        c: 'accent',
        pt: 26,
        on: 'glassbar',
        render: (p) => ico(p, 26, 'accent', [56, 44]),
      },
      {
        name: 'Tab bar · not selected',
        spec: '≈ 26 pt, set by iOS · colour chosen by iOS: shown as primary (white-ish on dark themes, dark on Mist)',
        c: 'primary',
        pt: 26,
        on: 'glassbar',
        render: (p) => ico(p, 26, 'primary', [56, 44]),
      },
      {
        name: 'Pager letter · on',
        spec: '13 pt, bold · 32 × 44 frame · 4 pt accent dot · on the background',
        c: 'accent',
        pt: 13,
        on: 'background',
        render: (p) => pager(p, 13, 'accent', [32, 44], 4),
      },
      {
        name: 'Pager letter · off',
        spec: '13 pt semibold, secondary',
        c: 'secondary',
        pt: 13,
        on: 'background',
        render: (p) => pager(p, 13, 'secondary', [32, 44], 0),
      },
      {
        name: 'Pager letter · collapsed, on',
        spec: '10.5 pt bold · 22 × 32 frame · 3 pt dot · in the folded pill',
        c: 'accent',
        pt: 10.5,
        on: 'glassbar',
        render: (p) => pager(p, 10.5, 'accent', [22, 32], 3),
      },
      {
        name: 'Pager letter · collapsed, off',
        spec: '10.5 pt semibold, secondary',
        c: 'secondary',
        pt: 10.5,
        on: 'glassbar',
        render: (p) => pager(p, 10.5, 'secondary', [22, 32], 0),
      },
      {
        name: 'Date arrows',
        spec: '12 pt bold, accent · 22 × 22, no surface',
        c: 'accent',
        pt: 12,
        on: 'background',
        render: (p) => ico(p, 12, 'accent', [22, 22]),
      },
      {
        name: 'Date arrows · disabled',
        spec: '12 pt, accent at 25%',
        c: 'accent',
        pt: 12,
        on: 'background',
        render: (p) => ico(p, 12, 'accent', [22, 22], { opacity: 0.25 }),
      },
      {
        name: 'Day row control · on',
        spec: '14 pt (calendar 15) semibold, accent · faint circle 44',
        c: 'accent',
        pt: 14,
        on: 'background',
        render: (p) => circle(p, 'faint', 44, ico(p, 14, 'accent')),
      },
      {
        name: 'Day row control · off',
        spec: '14 pt semibold, secondary · faint circle 44',
        c: 'secondary',
        pt: 14,
        on: 'background',
        render: (p) => circle(p, 'faint', 44, ico(p, 14, 'secondary')),
      },
    ],
  },
  {
    title: 'Discover',
    spots: [
      {
        name: 'Discover tile',
        spec: '23 pt medium, accent · 26 tall frame · panel 136 tall, 24 corners, 16 padding',
        c: 'accent',
        pt: 23,
        on: 'background',
        render: (p) => {
          const z = p.z
          return (
            <span className="pv-tile" style={{ width: 164 * z, height: 136 * z, padding: 16 * z, borderRadius: 24 * z }}>
              {ico(p, 23, 'accent', [23, 26])}
              <span className="pv-tile-foot" style={{ gap: 4 * z }}>
                {text(p, name(p), 20, 700, 'cabinet', 'primary')}
                {text(p, '3 this week', 15, 500, 'switzer', 'secondary')}
              </span>
            </span>
          )
        },
      },
      {
        name: 'Discover tile · empty action',
        spec: '≈ 15 pt icon + Switzer Medium 15, accent',
        c: 'accent',
        pt: 15,
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 6 * p.z }}>
            {ico(p, 15, 'accent')}
            {text(p, 'Add a record', 15, 500, 'switzer', 'accent')}
          </span>
        ),
      },
      {
        name: 'Discover search result',
        spec: '20 pt medium, accent · 28 pt slot · on the panel',
        c: 'accent',
        pt: 20,
        on: 'list',
        render: (p) => (
          <span className="pv-line" style={{ gap: 10 * p.z, minHeight: 48 * p.z }}>
            {ico(p, 20, 'accent', [28, 20])}
            {text(p, name(p), 17, 500, 'switzer', 'primary')}
          </span>
        ),
      },
    ],
  },
  {
    title: 'Cards and rows',
    spots: [
      {
        name: 'Card title icon',
        spec: '15 pt semibold, accent · on the panel',
        c: 'accent',
        pt: 15,
        on: 'panel',
        render: (p) => (
          <span className="pv-inline" style={{ gap: 8 * p.z }}>
            {ico(p, 15, 'accent')}
            {text(p, name(p), 19, 700, 'cabinet', 'primary')}
          </span>
        ),
      },
      {
        name: 'Card action (pen etc.)',
        spec: '16 pt semibold, accent · 36 × 32',
        c: 'accent',
        pt: 16,
        on: 'panel',
        render: (p) => ico(p, 16, 'accent', [36, 32]),
      },
      {
        name: 'ⓘ info',
        spec: '17 pt regular, secondary · 44 × 44',
        c: 'secondary',
        pt: 17,
        on: 'panel',
        render: (p) => ico(p, 17, 'secondary', [44, 44]),
      },
      {
        name: 'List rows (Settings, Profile, Log book)',
        spec: '15 pt semibold, accent · 24 pt wide slot · tertiary chevron',
        c: 'accent',
        pt: 15,
        on: 'list',
        render: (p) => (
          <span className="pv-line" style={{ gap: 12 * p.z, minHeight: 48 * p.z }}>
            {ico(p, 15, 'accent', [24, 24])}
            {text(p, name(p), 16, 500, 'switzer', 'primary', { flex: 1 })}
            {chevron(p, 13, 'tertiary')}
          </span>
        ),
      },
      {
        name: 'Row chevron slot',
        spec: '11–13 pt semibold, tertiary',
        c: 'tertiary',
        pt: 12,
        on: 'panel',
        render: (p) => ico(p, 12, 'tertiary'),
      },
    ],
  },
]
