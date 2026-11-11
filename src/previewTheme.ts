import { sizesOf, type Icon } from './model'

/* ---------- Themes, from the app's colour table ---------- */

export type Theme = {
  name: string
  dark: boolean
  mesh: { from: string; to: string; centre: string }
  panel: string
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

export const THEMES: Theme[] = [
  {
    name: 'Jade',
    dark: true,
    mesh: { from: '#040F10', to: '#0B4547', centre: '#061516' },
    panel: '#1B252C',
    sheet: '#1F2830',
    accent: '#4CD0DC',
    onAccent: '#000000',
    ...DARK_LABEL,
  },
  {
    name: 'Mist',
    dark: false,
    mesh: { from: '#FFFFFF', to: '#C4DCF5', centre: '#FFFFFF' },
    panel: '#F6F8FD',
    sheet: '#F4F7FD',
    accent: '#2563C9',
    onAccent: '#FFFFFF',
    ...LIGHT_LABEL,
  },
  {
    name: 'Obsidian',
    dark: true,
    mesh: { from: '#07060B', to: '#6331A0', centre: '#07050E' },
    panel: '#221E2E',
    sheet: '#272334',
    accent: '#B8A4FF',
    onAccent: '#000000',
    ...DARK_LABEL,
  },
]

/* ---------- Colours an icon can take ---------- */

export type ColorKey = 'accent' | 'onAccent' | 'primary' | 'secondary' | 'grey' | 'tertiary' | 'white' | 'green' | 'red' | 'systemRed'

const FIXED: Partial<Record<ColorKey, string>> = {
  white: '#FFFFFF',
  green: '#4DC778',
  red: '#ED5454',
  grey: '#8E8E93',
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
}

/** The filter chips. Each one covers one or more colours. */
export const COLOR_TYPES: { id: string; label: string; keys: ColorKey[]; swatch: ColorKey }[] = [
  { id: 'accent', label: 'Accent', keys: ['accent'], swatch: 'accent' },
  { id: 'onAccent', label: 'On accent', keys: ['onAccent'], swatch: 'onAccent' },
  { id: 'primary', label: 'Primary', keys: ['primary'], swatch: 'primary' },
  { id: 'secondary', label: 'Secondary', keys: ['secondary', 'grey'], swatch: 'secondary' },
  { id: 'tertiary', label: 'Tertiary', keys: ['tertiary'], swatch: 'tertiary' },
  { id: 'white', label: 'White on colour', keys: ['white'], swatch: 'white' },
  { id: 'status', label: 'Green / red', keys: ['green', 'red', 'systemRed'], swatch: 'red' },
]

/** The drawn size closest to the point size the app asks for. Ties go to the larger drawing. */
export function nearest(icon: Icon, pt: number): number {
  let best = icon.source
  for (const s of sizesOf(icon)) {
    const d = Math.abs(s - pt) - Math.abs(best - pt)
    if (d < 0 || (d === 0 && s > best)) best = s
  }
  return best
}

/** How far an icon is stretched from its drawn master to reach a point size. */
export function scaling(icon: Icon, pt: number) {
  const master = nearest(icon, pt)
  const scale = pt / master
  return { master, scale, stroke: icon.variants[master].strokeWidth * scale, stretched: scale < 0.75 || scale > 1.25 }
}

const fmt = (n: number) => String(Math.round(n * 100) / 100)

/** One line for a column header: the master, the scale and the stroke the icons end up with. */
export function scalingNote(icons: Icon[], pt: number): { text: string; stretched: boolean } {
  const all = icons.map((i) => scaling(i, pt))
  const masters = [...new Set(all.map((a) => a.master))]
  const strokes = all.map((a) => a.stroke)
  const lo = Math.min(...strokes)
  const hi = Math.max(...strokes)
  const stroke = fmt(lo) === fmt(hi) ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`
  const from = masters.length === 1 ? `${masters[0]} × ${fmt(all[0].scale)}` : `masters ${masters.sort((a, b) => a - b).join(', ')}`
  return { text: `from ${from} · stroke ${stroke}`, stretched: all.some((a) => a.stretched) }
}
