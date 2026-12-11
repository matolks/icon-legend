import type { CSSProperties } from 'react'
import { sizesOf, type Icon } from './core/model'
import { checkIcon } from './core/checks'
import { isStretched, nearestMaster, type Mode, type Theme, type ThemeColors } from './core/theme'

/** A theme in one mode: everything the preview places draw with. */
export type Look = ThemeColors & { dark: boolean; font: string; radius: number }

export const lookOf = (t: Theme, mode: Mode): Look => ({ ...t[mode], dark: mode === 'dark', font: t.font, radius: t.radius })

/* ---------- Colours an icon can take ---------- */

export type ColorKey = 'accent' | 'onAccent' | 'text' | 'muted' | 'faint' | 'white' | 'success' | 'danger' | 'warning'

const FIELD: Record<Exclude<ColorKey, 'white'>, keyof ThemeColors> = {
  accent: 'accent',
  onAccent: 'onAccent',
  text: 'text',
  muted: 'textMuted',
  faint: 'textFaint',
  success: 'success',
  danger: 'danger',
  warning: 'warning',
}

export const colorOf = (key: ColorKey, l: Look): string => (key === 'white' ? '#FFFFFF' : l[FIELD[key]])

export const COLOR_LABEL: Record<ColorKey, string> = {
  accent: 'Accent',
  onAccent: 'On accent',
  text: 'Text',
  muted: 'Muted text',
  faint: 'Faint text',
  white: 'White',
  success: 'Success',
  danger: 'Danger',
  warning: 'Warning',
}

/** The filter chips. Each one covers one or more colours. */
export const COLOR_TYPES: { id: string; label: string; keys: ColorKey[]; swatch: ColorKey }[] = [
  { id: 'accent', label: 'Accent', keys: ['accent'], swatch: 'accent' },
  { id: 'onAccent', label: 'On accent', keys: ['onAccent'], swatch: 'onAccent' },
  { id: 'text', label: 'Text', keys: ['text'], swatch: 'text' },
  { id: 'muted', label: 'Muted', keys: ['muted'], swatch: 'muted' },
  { id: 'faint', label: 'Faint', keys: ['faint'], swatch: 'faint' },
  { id: 'white', label: 'White', keys: ['white'], swatch: 'white' },
  { id: 'status', label: 'Status', keys: ['success', 'danger', 'warning'], swatch: 'danger' },
]

/* ---------- Which drawing a size uses ---------- */

/** The icon's drawing nearest `px`: a 20 drawing serves a 19 px place better than a stretched 24. */
export const drawingFor = (icon: Icon, px: number): number => nearestMaster(sizesOf(icon), px)

/** What a size does to an icon: the drawing it uses, the scale, and the stroke it ends up with. */
export function scaling(icon: Icon, px: number) {
  const master = drawingFor(icon, px)
  const scale = px / master
  return { master, shown: px, scale, stroke: icon.variants[master].strokeWidth * scale, stretched: isStretched(px, master) }
}

const fmt = (n: number) => String(Math.round(n * 100) / 100)

/** One line for a column header: the drawings used and the stroke the icons end up with. */
export function scalingNote(icons: Icon[], px: number): { text: string; stretched: boolean } {
  const all = icons.map((i) => scaling(i, px))
  const strokes = all.map((a) => a.stroke)
  const lo = Math.min(...strokes)
  const hi = Math.max(...strokes)
  const stroke = fmt(lo) === fmt(hi) ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`
  const masters = [...new Set(all.map((a) => a.master))].sort((a, b) => a - b).join(' or ')
  return { text: `${masters} drawing → ${fmt(px)} px · stroke ${stroke}`, stretched: all.some((a) => a.stretched) }
}

/* ---------- Problems a size shows ---------- */

/**
 * What's wrong with an icon at one size, in words: stretched more than 25% from its nearest
 * drawing, or that drawing fails a guide check. Empty when it's fine.
 */
export function problemsAt(icon: Icon, px: number): string[] {
  const s = scaling(icon, px)
  const out = s.stretched ? [`the ${s.master} drawing is stretched to ${fmt(px)} px`] : []
  for (const f of checkIcon(icon, s.master)) if (f.level === 'error') out.push(f.message)
  return out
}

/** The theme's colours as CSS variables, for one stage. */
export function varsOf(look: Look): CSSProperties {
  return {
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
}
