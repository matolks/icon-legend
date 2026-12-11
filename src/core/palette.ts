import { parseColor } from './themeRender'
import type { Mode, ThemeColors } from './theme'

/*
 * A whole palette from one accent colour, and contrast checks on any palette, so making a
 * theme can start from a single pick and still warn when text gets hard to read.
 */

type RGB = [number, number, number]

const hex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`

function rgbToHsl([r, g, b]: RGB): [number, number, number] {
  const [x, y, z] = [r / 255, g / 255, b / 255]
  const max = Math.max(x, y, z)
  const min = Math.min(x, y, z)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h = max === x ? (y - z) / d + (y < z ? 6 : 0) : max === y ? (z - x) / d + 2 : (x - y) / d + 4
  return [h * 60, s, l]
}

function hsl(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return hex([f(0) * 255, f(8) * 255, f(4) * 255])
}

/** WCAG relative luminance of a colour, or null when it can't be read. */
function luminance(c: string): number | null {
  const p = parseColor(c)
  if (!p) return null
  const ch = (v: number) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * ch(p[0]) + 0.7152 * ch(p[1]) + 0.0722 * ch(p[2])
}

/** WCAG contrast ratio, 1 to 21, or null when either colour can't be read. */
export function contrast(a: string, b: string): number | null {
  const x = luminance(a)
  const y = luminance(b)
  if (x === null || y === null) return null
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/**
 * A light or dark palette built around `accent`: neutrals tinted toward its hue, the accent
 * nudged until it stands out from the page, and black or white on it, whichever reads better.
 */
export function paletteFrom(accent: string, mode: Mode): ThemeColors {
  const p = parseColor(accent)
  const [h, s0, l0] = p ? rgbToHsl([p[0], p[1], p[2]]) : [220, 0.8, 0.5]
  const tint = Math.min(s0, 0.6) * 0.18
  const dark = mode === 'dark'
  const background = dark ? hsl(h, tint, 0.08) : hsl(h, tint, 0.985)
  let l = l0
  let acc = hsl(h, s0, l)
  // Lift or deepen the accent until icons in it hold 3:1 against the page.
  for (let i = 0; i < 20 && (contrast(acc, background) ?? 21) < 3; i++) {
    l = dark ? Math.min(0.85, l + 0.04) : Math.max(0.2, l - 0.04)
    acc = hsl(h, s0, l)
  }
  const onAccent = (contrast('#ffffff', acc) ?? 0) >= (contrast('#111111', acc) ?? 0) ? '#ffffff' : '#111111'
  return dark
    ? {
        background,
        surface: hsl(h, tint, 0.12),
        raised: hsl(h, tint, 0.17),
        text: hsl(h, tint, 0.95),
        textMuted: hsl(h, tint, 0.7),
        textFaint: hsl(h, tint, 0.5),
        accent: acc,
        onAccent,
        danger: '#f87171',
        success: '#4ade80',
        warning: '#fbbf24',
      }
    : {
        background,
        surface: '#ffffff',
        raised: hsl(h, tint, 0.955),
        text: hsl(h, tint, 0.1),
        textMuted: hsl(h, tint * 0.8, 0.4),
        textFaint: hsl(h, tint * 0.6, 0.58),
        accent: acc,
        onAccent,
        danger: '#dc2626',
        success: '#16a34a',
        warning: '#b45309',
      }
}

export type ContrastIssue = { what: string; ratio: number; want: number }

/** Pairs in a palette that read poorly, each with its ratio and the ratio it should reach. */
export function contrastIssues(c: ThemeColors): ContrastIssue[] {
  const pairs: [string, string, string, number][] = [
    ['Text on background', c.text, c.background, 4.5],
    ['Text on surface', c.text, c.surface, 4.5],
    ['Muted text on background', c.textMuted, c.background, 3],
    ['Accent icons on background', c.accent, c.background, 3],
    ['On accent over accent', c.onAccent, c.accent, 3],
    ['Danger on background', c.danger, c.background, 3],
  ]
  const out: ContrastIssue[] = []
  for (const [what, a, b, want] of pairs) {
    const ratio = contrast(a, b)
    if (ratio !== null && ratio < want) out.push({ what, ratio: Math.round(ratio * 10) / 10, want })
  }
  return out
}
