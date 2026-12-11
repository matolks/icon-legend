import { styleSizes, uid, type LibraryStyle } from './model'

/*
 * Themes belong to a library: the colours, corner radius, font and icon sizes of the UI the
 * icons will live in. The preview draws with them, and an agent can read a project's own
 * tokens and write one through the MCP server.
 */

export type ThemeColors = {
  /** The page. */
  background: string
  /** Cards, panels, list groups. */
  surface: string
  /** Things lifted off a surface: menus, tiles, keys. */
  raised: string
  text: string
  textMuted: string
  textFaint: string
  accent: string
  /** Text and icons on an accent fill. */
  onAccent: string
  danger: string
  success: string
  warning: string
}

export const COLOR_FIELDS: { key: keyof ThemeColors; label: string }[] = [
  { key: 'background', label: 'Background' },
  { key: 'surface', label: 'Surface' },
  { key: 'raised', label: 'Raised' },
  { key: 'text', label: 'Text' },
  { key: 'textMuted', label: 'Muted text' },
  { key: 'textFaint', label: 'Faint text' },
  { key: 'accent', label: 'Accent' },
  { key: 'onAccent', label: 'On accent' },
  { key: 'danger', label: 'Danger' },
  { key: 'success', label: 'Success' },
  { key: 'warning', label: 'Warning' },
]

/**
 * Icon sizes by role, so a place in the preview asks for "small" or "large" rather than a
 * number, and every theme can say what those mean in px.
 */
export const SIZE_ROLES = ['xs', 'sm', 'md', 'lg', 'xl'] as const
export type SizeRole = (typeof SIZE_ROLES)[number]
export const ROLE_LABEL: Record<SizeRole, string> = { xs: 'Extra small', sm: 'Small', md: 'Medium', lg: 'Large', xl: 'Extra large' }
export const ROLE_USE: Record<SizeRole, string> = {
  xs: 'badges, inline with small text',
  sm: 'inline with body text, list rows, menus',
  md: 'buttons, inputs, toolbars',
  lg: 'tab bars, headers, navigation',
  xl: 'tiles, empty states, feature cards',
}

export type Theme = {
  id: string
  name: string
  light: ThemeColors
  dark: ThemeColors
  /** Corner radius of a card, in px. Buttons stay pills; smaller parts scale from this. */
  radius: number
  /** A CSS font-family list. */
  font: string
  sizes: Record<SizeRole, number>
}

export type Mode = 'light' | 'dark'

const NEUTRAL_LIGHT: ThemeColors = {
  background: '#F4F4F5',
  surface: '#FFFFFF',
  raised: '#FAFAFA',
  text: '#18181B',
  textMuted: '#71717A',
  textFaint: '#A1A1AA',
  accent: '#2563EB',
  onAccent: '#FFFFFF',
  danger: '#DC2626',
  success: '#16A34A',
  warning: '#D97706',
}

const NEUTRAL_DARK: ThemeColors = {
  background: '#111113',
  surface: '#1C1C1F',
  raised: '#27272A',
  text: '#FAFAFA',
  textMuted: '#A1A1AA',
  textFaint: '#52525B',
  accent: '#60A5FA',
  onAccent: '#0B1220',
  danger: '#F87171',
  success: '#4ADE80',
  warning: '#FBBF24',
}

export const SYSTEM_FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"

const nearestOf = (list: number[], want: number) => list.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) - 1e-9 ? b : a))

/**
 * Role sizes that fit the library: small and large are its sizes nearest 16 and 24, medium
 * sits between them, and the ends step out by a quarter and a third.
 */
export function defaultRoleSizes(style?: LibraryStyle): Record<SizeRole, number> {
  const sizes = styleSizes(style)
  const sm = nearestOf(sizes, 16)
  const bigger = sizes.filter((s) => s > sm)
  const lg = bigger.length ? nearestOf(bigger, 24) : Math.round(sm * 1.5)
  return { xs: Math.max(8, Math.round(sm * 0.75)), sm, md: Math.round((sm + lg) / 2), lg, xl: Math.round((lg * 4) / 3) }
}

/** A plain grey theme with a blue accent, so a library with no themes still previews. */
export function starterTheme(style?: LibraryStyle, name = 'Neutral'): Theme {
  return { id: uid(), name, light: { ...NEUTRAL_LIGHT }, dark: { ...NEUTRAL_DARK }, radius: 12, font: SYSTEM_FONT, sizes: defaultRoleSizes(style) }
}

/** The library's themes, or the starter alone when it has none. */
export function themesOf(style?: LibraryStyle): Theme[] {
  const own = (style?.themes ?? []).filter((t) => t && typeof t.id === 'string')
  return own.length ? own : [{ ...starterTheme(style), id: 'starter' }]
}

/* ---------- Checking what comes in from a form, a file or an agent ---------- */

const COLOR_RE = /^(#[0-9a-f]{3,4}|#[0-9a-f]{6}|#[0-9a-f]{8}|(rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^;{}<>()]{1,80}\)|[a-z]{3,20})$/i

/** True for a colour CSS can read: hex, rgb(), hsl(), oklch() and the like, or a name. */
export function isColor(v: unknown): v is string {
  return typeof v === 'string' && COLOR_RE.test(v.trim()) && !/^(inherit|initial|unset|revert|currentcolor)$/i.test(v.trim())
}

const cleanFont = (v: string) => v.replace(/[;{}<>\\]/g, '').trim().slice(0, 200)

/**
 * A full theme from partial input laid over `base` (or the starter). Throws with every
 * problem in one message, so an agent can fix them all in one go.
 */
export function checkTheme(input: unknown, base?: Theme, style?: LibraryStyle): Theme {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>
  const from = base ?? starterTheme(style)
  const problems: string[] = []
  const colors = (mode: Mode): ThemeColors => {
    const given = (o[mode] && typeof o[mode] === 'object' ? o[mode] : {}) as Record<string, unknown>
    const out = { ...from[mode] }
    for (const [k, v] of Object.entries(given)) {
      if (!COLOR_FIELDS.some((f) => f.key === k)) problems.push(`${mode}.${k} isn't a theme colour; use ${COLOR_FIELDS.map((f) => f.key).join(', ')}`)
      else if (!isColor(v)) problems.push(`${mode}.${k} "${String(v)}" isn't a colour`)
      else out[k as keyof ThemeColors] = v.trim()
    }
    return out
  }
  const light = colors('light')
  const dark = colors('dark')
  const sizes = { ...from.sizes }
  if (o.sizes && typeof o.sizes === 'object') {
    for (const [k, v] of Object.entries(o.sizes as Record<string, unknown>)) {
      if (!(SIZE_ROLES as readonly string[]).includes(k)) problems.push(`sizes.${k} isn't a role; use ${SIZE_ROLES.join(', ')}`)
      else if (typeof v !== 'number' || !(v >= 6 && v <= 256)) problems.push(`sizes.${k} must be a number of px from 6 to 256`)
      else sizes[k as SizeRole] = Math.round(v * 10) / 10
    }
  }
  for (let i = 1; i < SIZE_ROLES.length; i++) {
    if (sizes[SIZE_ROLES[i]] < sizes[SIZE_ROLES[i - 1]]) problems.push(`sizes must grow from xs to xl (${SIZE_ROLES[i]} is smaller than ${SIZE_ROLES[i - 1]})`)
  }
  let radius = from.radius
  if (o.radius !== undefined) {
    if (typeof o.radius !== 'number' || !(o.radius >= 0 && o.radius <= 48)) problems.push('radius must be a number of px from 0 to 48')
    else radius = o.radius
  }
  let font = from.font
  if (o.font !== undefined) {
    if (typeof o.font !== 'string' || !cleanFont(o.font)) problems.push('font must be a CSS font-family list')
    else font = cleanFont(o.font)
  }
  let name = from.name
  if (o.name !== undefined) {
    if (typeof o.name !== 'string' || !o.name.trim()) problems.push('name must be some text')
    else name = o.name.trim().slice(0, 60)
  }
  if (problems.length) throw new Error(`The theme has ${problems.length === 1 ? 'a problem' : 'problems'}: ${problems.join('; ')}.`)
  return { id: typeof o.id === 'string' && o.id ? o.id : from.id, name, light, dark, radius, font, sizes }
}

/* ---------- Which drawing shows at a size ---------- */

/** The library drawing nearest `px`; between two equally near, the larger keeps more detail. */
export function nearestMaster(sizes: number[], px: number): number {
  const sorted = [...sizes].sort((a, b) => b - a)
  return sorted.reduce((a, b) => (Math.abs(b - px) < Math.abs(a - px) - 1e-9 ? b : a))
}

/** Drawings shown more than 25% off their own size read too thin or too heavy. */
export const isStretched = (px: number, master: number) => px / master < 0.75 || px / master > 1.25

/* ---------- Import: read a theme out of CSS custom properties or a tokens file ---------- */

type Found = { light: Partial<ThemeColors>; dark: Partial<ThemeColors>; radius?: number; font?: string; sizes: Partial<Record<SizeRole, number>> }

/** Words in a token name that point at each theme field, most specific first. */
const NAME_HINTS: [keyof ThemeColors, RegExp][] = [
  ['onAccent', /(on[-_ ]?(accent|primary|brand))|((accent|primary|brand)[-_ ]?(foreground|fg|contrast|text|on))/i],
  ['textFaint', /(text|fg|foreground|content)[-_ ]?(faint|subtle|disabled|tertiary|placeholder|quaternary)|placeholder/i],
  ['textMuted', /(text|fg|foreground|content)[-_ ]?(muted|secondary|dim|soft|weak)|muted[-_ ]?(foreground|fg|text)/i],
  ['danger', /danger|destructive|error|critical|negative/i],
  ['success', /success|positive|valid/i],
  ['warning', /warning|caution|attention/i],
  ['accent', /accent|primary|brand|tint/i],
  ['raised', /raised|elevated|popover|overlay|muted$|secondary$|card[-_ ]?(hover|raised)/i],
  ['surface', /surface|card|panel|container/i],
  ['text', /^(text|fg|foreground|content|on[-_ ]?(background|surface))$|(text|fg|foreground)[-_ ]?(default|primary|base)?$/i],
  ['background', /^(bg|background|canvas|page|base)$|(background|bg)[-_ ]?(default|base|page|canvas|primary)?$/i],
]

const fieldFor = (name: string): keyof ThemeColors | undefined => NAME_HINTS.find(([, re]) => re.test(name))?.[0]

/** shadcn and Tailwind v4 keep bare HSL triples like "222 47% 11%" in variables. */
function asColor(v: string): string | undefined {
  const t = v.trim().replace(/\s*!important$/, '')
  if (isColor(t)) return t
  if (/^\d+(\.\d+)?(deg)?\s+\d+(\.\d+)?%\s+\d+(\.\d+)?%(\s*\/\s*[\d.]+%?)?$/.test(t)) return `hsl(${t})`
  return undefined
}

const px = (v: string): number | undefined => {
  const m = v.trim().match(/^(\d+(\.\d+)?)(px|rem)?$/)
  if (!m) return undefined
  return m[3] === 'rem' ? Number(m[1]) * 16 : Number(m[1])
}

function noteVar(found: Found, mode: Mode, rawName: string, value: string) {
  const name = rawName.replace(/^--/, '').replace(/^(color|colors|clr|theme)[-_.]/i, '')
  const lower = name.toLowerCase()
  if (/radius|rounded|corner/.test(lower)) {
    const r = px(value)
    if (r !== undefined && (found.radius === undefined || /(^|[-_])(lg|card|md|default|base)$|^radius$/.test(lower))) found.radius = r
    return
  }
  if (/font[-_]?(family|sans|body|base|ui)?$/.test(lower) && !/size|weight/.test(lower)) {
    if (!found.font || /sans|body|base|ui/.test(lower)) found.font = cleanFont(value.replace(/^var\(.*\)$/, ''))
    return
  }
  if (/icon/.test(lower)) {
    const n = px(value)
    const role = SIZE_ROLES.find((r) => new RegExp(`(^|[-_])${r}$`).test(lower))
    if (n !== undefined && role) found.sizes[role] = n
    return
  }
  const color = asColor(value)
  const field = color && fieldFor(name)
  if (color && field && found[mode][field] === undefined) found[mode][field] = color
}

/** Read `--name: value` pairs, sorting each block into light or dark by its selector. */
function readCss(text: string, found: Found) {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, '')
  const block = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  let any = false
  while ((m = block.exec(clean))) {
    const selector = m[1]
    const dark = /\.dark|dark|prefers-color-scheme:\s*dark/i.test(selector) || /prefers-color-scheme:\s*dark/i.test(clean.slice(Math.max(0, m.index - 200), m.index))
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
      any = true
      noteVar(found, dark ? 'dark' : 'light', d[1], d[2])
    }
  }
  if (!any) for (const d of clean.matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) noteVar(found, 'light', d[1], d[2])
}

/** Walk a tokens object (Style Dictionary, Tokens Studio, a Tailwind colors map). */
function readJson(data: unknown, found: Found, path: string[] = [], mode: Mode = 'light') {
  if (!data || typeof data !== 'object') return
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    const here = [...path, k]
    const m: Mode = /^dark$/i.test(k) ? 'dark' : /^light$/i.test(k) ? 'light' : mode
    if (v && typeof v === 'object' && ('value' in v || '$value' in v)) {
      const val = (v as { value?: unknown; $value?: unknown }).$value ?? (v as { value?: unknown }).value
      if (typeof val === 'string' || typeof val === 'number') noteVar(found, m, here.filter((p) => !/^(dark|light)$/i.test(p)).join('-'), String(val))
    } else if (typeof v === 'string' || typeof v === 'number') {
      const name = here.filter((p) => !/^(dark|light)$/i.test(p)).join('-').replace(/-(default|DEFAULT)$/, '')
      noteVar(found, m, name, String(v))
    } else readJson(v, found, here, m)
  }
}

/**
 * A theme from pasted CSS variables or a JSON tokens file, laid over `base`. Returns what it
 * found, so the form can say which fields it filled and which it left.
 */
export function themeFromText(text: string, base: Theme): { theme: Theme; filled: string[] } {
  const found: Found = { light: {}, dark: {}, sizes: {} }
  const t = text.trim()
  if (!t) throw new Error('Paste some CSS or a tokens file first.')
  if (t.startsWith('{')) {
    let data: unknown
    try {
      data = JSON.parse(t)
    } catch {
      throw new Error('That looks like JSON but doesn’t parse.')
    }
    readJson(data, found)
  } else readCss(t, found)

  const filled: string[] = []
  const light = { ...base.light, ...found.light }
  // A file with one palette only gives the dark side what it has, and keeps the base for the rest.
  const dark = { ...base.dark, ...found.dark }
  for (const f of COLOR_FIELDS) {
    if (found.light[f.key]) filled.push(`${f.label} (light)`)
    if (found.dark[f.key]) filled.push(`${f.label} (dark)`)
  }
  const sizes = { ...base.sizes, ...found.sizes }
  for (const r of SIZE_ROLES) if (found.sizes[r]) filled.push(`${ROLE_LABEL[r]} icon size`)
  if (found.radius !== undefined) filled.push('Corner radius')
  if (found.font) filled.push('Font')
  if (!filled.length) throw new Error('Found no colours, radius or font in that. It reads CSS custom properties (--name: value) and JSON tokens.')
  const theme = checkTheme({ light, dark, sizes, radius: found.radius !== undefined ? Math.min(48, found.radius) : base.radius, font: found.font || base.font }, base)
  return { theme, filled }
}

export const newThemeId = uid
