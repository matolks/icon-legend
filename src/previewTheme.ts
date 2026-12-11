import { sizesOf, type Icon } from './core/model'

/* ---------- Themes, from the app's colour table ---------- */

export type Theme = {
  name: string
  dark: boolean
  mesh: { from: string; to: string; centre: string }
  /** Panel surface: the base mixed with the accent, with its opacity. */
  panel: string
  /** Raised: the solid colour of things lifted off a panel. */
  raised: string
  /** The page behind the preview table. */
  sheet: string
  accent: string
  onAccent: string
  primary: string
  secondary: string
  tertiary: string
  quaternary: string
}

const DARK_LABEL = { primary: '#FFFFFF', secondary: 'rgb(235 235 245 / 0.6)', tertiary: 'rgb(235 235 245 / 0.3)', quaternary: 'rgb(235 235 245 / 0.18)' }
const LIGHT_LABEL = { primary: '#000000', secondary: 'rgb(60 60 67 / 0.6)', tertiary: 'rgb(60 60 67 / 0.3)', quaternary: 'rgb(60 60 67 / 0.18)' }

/** The app's five themes, from its colour table. */
export const THEMES: Theme[] = [
  {
    name: 'Obsidian',
    dark: true,
    mesh: { from: '#07060B', to: '#6331A0', centre: '#07050E' },
    panel: 'rgb(43 38 57 / 0.84)',
    raised: '#3C374F',
    sheet: '#1B1824',
    accent: '#B8A4FF',
    onAccent: '#000000',
    ...DARK_LABEL,
  },
  {
    name: 'Jade',
    dark: true,
    mesh: { from: '#040F10', to: '#0B4547', centre: '#061516' },
    panel: 'rgb(28 45 52 / 0.84)',
    raised: '#2A3E4A',
    sheet: '#141E23',
    accent: '#4CD0DC',
    onAccent: '#000000',
    ...DARK_LABEL,
  },
  {
    name: 'Silver',
    dark: false,
    mesh: { from: '#FFFFFF', to: '#D3D7DD', centre: '#FFFFFF' },
    panel: 'rgb(244 245 245 / 0.86)',
    raised: '#FAFAFA',
    sheet: '#F3F4F5',
    accent: '#2C323B',
    onAccent: '#FFFFFF',
    ...LIGHT_LABEL,
  },
  {
    name: 'Mist',
    dark: false,
    mesh: { from: '#FFFFFF', to: '#C4DCF5', centre: '#FFFFFF' },
    panel: 'rgb(244 247 252 / 0.86)',
    raised: '#FAFBFE',
    sheet: '#F4F7FD',
    accent: '#2563C9',
    onAccent: '#FFFFFF',
    ...LIGHT_LABEL,
  },
  {
    name: 'Sand',
    dark: false,
    mesh: { from: '#FFFFFF', to: '#E9DCCB', centre: '#FFFFFF' },
    panel: 'rgb(248 247 245 / 0.86)',
    raised: '#FCFBFA',
    sheet: '#F8F5F1',
    accent: '#7A5638',
    onAccent: '#FFFFFF',
    ...LIGHT_LABEL,
  },
]

/* ---------- Colours an icon can take ---------- */

export type ColorKey = 'accent' | 'onAccent' | 'primary' | 'secondary' | 'grey' | 'tertiary' | 'white' | 'green' | 'red' | 'systemRed' | 'amber'

const FIXED: Partial<Record<ColorKey, string>> = {
  white: '#FFFFFF',
  green: '#4DC778',
  red: '#ED5454',
  grey: '#8E8E93',
  amber: '#F5A524',
}

export function colorOf(key: ColorKey, t: Theme): string {
  if (key === 'systemRed') return t.dark ? '#FF453A' : '#FF3B30'
  return FIXED[key] ?? t[key as 'accent']
}

export const COLOR_LABEL: Record<ColorKey, string> = {
  accent: 'Accent',
  onAccent: 'On accent',
  primary: 'Primary',
  secondary: 'Secondary',
  grey: 'iOS grey',
  tertiary: 'Tertiary',
  white: 'White',
  green: 'Green',
  red: 'Red',
  systemRed: 'System red',
  amber: 'Amber',
}

/** The filter chips. Each one covers one or more colours. */
export const COLOR_TYPES: { id: string; label: string; keys: ColorKey[]; swatch: ColorKey }[] = [
  { id: 'accent', label: 'Accent', keys: ['accent'], swatch: 'accent' },
  { id: 'onAccent', label: 'On accent', keys: ['onAccent'], swatch: 'onAccent' },
  { id: 'primary', label: 'Primary', keys: ['primary'], swatch: 'primary' },
  { id: 'secondary', label: 'Secondary', keys: ['secondary', 'grey'], swatch: 'secondary' },
  { id: 'tertiary', label: 'Tertiary', keys: ['tertiary'], swatch: 'tertiary' },
  { id: 'white', label: 'White', keys: ['white'], swatch: 'white' },
  { id: 'status', label: 'Red / amber', keys: ['green', 'red', 'systemRed', 'amber'], swatch: 'red' },
]

/**
 * Library icons have two drawings. The 24 drawing is enlarged 1.15× when the symbols are
 * made, and Distance gets another 1.1× on top. The 16 drawing is used as it is.
 */
export const LARGE_BOOST = 1.15
export const DISTANCE_BOOST = 1.1

export type Drawing = 16 | 24

/**
 * The drawing a place uses. The place names 16 or 24, and that stays its drawing, but an extra
 * size the icon has (20, 32…) takes over when it's nearer to the size on screen, so a 20 drawing
 * serves a 19 pt place better than a stretched 24. Lacking the named size, the nearest one wins.
 */
export function drawingFor(icon: Icon, want: Drawing, shown: number = want): number {
  const other = want === 16 ? 24 : 16
  let best = icon.variants[want] ? want : icon.source
  const off = (s: number) => Math.abs(s - shown)
  for (const s of sizesOf(icon)) {
    if (s === other && icon.variants[want]) continue
    if (off(s) < off(best) - 1e-9) best = s
  }
  return best
}

/** How much bigger than its point size an icon draws, from the drawing it uses. */
export function boostFor(icon: Icon, drawing: Drawing): number {
  if (drawing !== 24) return 1
  return /^distance$/i.test(icon.name.trim()) ? LARGE_BOOST * DISTANCE_BOOST : LARGE_BOOST
}

/** What a place does to an icon: the drawing, the size it shows at, and its stroke there. */
export function scaling(icon: Icon, pt: number, drawing: Drawing) {
  const shown = pt * boostFor(icon, drawing)
  const master = drawingFor(icon, drawing, shown)
  const scale = shown / master
  return { master, shown, scale, stroke: icon.variants[master].strokeWidth * scale, stretched: scale < 0.75 || scale > 1.25 }
}

const fmt = (n: number) => String(Math.round(n * 100) / 100)

/** One line for a column header: the drawing, its boost, and the stroke the icons end up with. */
export function scalingNote(icons: Icon[], pt: number, drawing: Drawing): { text: string; stretched: boolean } {
  const all = icons.map((i) => scaling(i, pt, drawing))
  const strokes = all.map((a) => a.stroke)
  const lo = Math.min(...strokes)
  const hi = Math.max(...strokes)
  const stroke = fmt(lo) === fmt(hi) ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`
  const boost = drawing === 24 ? ` × ${LARGE_BOOST}` : ''
  return { text: `${drawing} drawing${boost} → ${fmt(pt * (drawing === 24 ? LARGE_BOOST : 1))} pt · stroke ${stroke}`, stretched: all.some((a) => a.stretched) }
}
