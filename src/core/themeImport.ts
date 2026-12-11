import { checkTheme, cleanFont, COLOR_FIELDS, isColor, ROLE_LABEL, ROLE_USE, SIZE_ROLES, type Mode, type SizeRole, type Theme, type ThemeColors } from './theme'

/*
 * Getting a theme from a project's own code, so nobody has to set one by hand. It reads CSS
 * custom properties (and Tailwind v4 @theme blocks), SCSS or Less variables, design-token
 * JSON, a Tailwind config, and the theme.json template an agent fills in. Several files can
 * go in at once; what each finds is merged, and the rest keeps the base theme's values.
 */

type Found = { light: Partial<ThemeColors>; dark: Partial<ThemeColors>; radius?: number; font?: string; sizes: Partial<Record<SizeRole, number>>; name?: string; sources: Record<string, string> }

const emptyFound = (): Found => ({ light: {}, dark: {}, sizes: {}, sources: {} })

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

const toPx = (v: string): number | undefined => {
  const m = v.trim().match(/^(\d+(\.\d+)?)(px|rem)?$/)
  if (!m) return undefined
  return m[3] === 'rem' ? Number(m[1]) * 16 : Number(m[1])
}

function noteVar(found: Found, mode: Mode, rawName: string, value: string, from: string) {
  const name = rawName.replace(/^(--|\$|@)/, '').replace(/^(color|colors|clr|theme)[-_.]/i, '')
  const lower = name.toLowerCase()
  if (/radius|rounded|corner/.test(lower)) {
    const r = toPx(value)
    if (r !== undefined && (found.radius === undefined || /(^|[-_])(lg|card|md|default|base)$|^radius$/.test(lower))) {
      found.radius = r
      found.sources.radius = `${from}: ${rawName}`
    }
    return
  }
  if (/font[-_]?(family|sans|body|base|ui)?$/.test(lower) && !/size|weight/.test(lower)) {
    const f = cleanFont(value.replace(/^var\(.*\)$/, ''))
    if (f && (!found.font || /sans|body|base|ui/.test(lower))) {
      found.font = f
      found.sources.font = `${from}: ${rawName}`
    }
    return
  }
  if (/icon/.test(lower)) {
    const n = toPx(value)
    const role = SIZE_ROLES.find((r) => new RegExp(`(^|[-_])${r}$`).test(lower))
    if (n !== undefined && role) {
      found.sizes[role] = n
      found.sources[`sizes.${role}`] = `${from}: ${rawName}`
    }
    return
  }
  const color = asColor(value)
  const field = color && fieldFor(name)
  if (color && field && found[mode][field] === undefined) {
    found[mode][field] = color
    found.sources[`${mode}.${field}`] = `${from}: ${rawName}`
  }
}

/** Read `--name: value` pairs, sorting each block into light or dark by its selector. */
function readCss(text: string, found: Found, from: string) {
  const clean = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
  const block = /([^{}]+)\{([^{}]*)\}/g
  let m: RegExpExecArray | null
  let any = false
  while ((m = block.exec(clean))) {
    const selector = m[1]
    const dark = /\.dark|dark|prefers-color-scheme:\s*dark/i.test(selector) || /prefers-color-scheme:\s*dark/i.test(clean.slice(Math.max(0, m.index - 200), m.index))
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
      any = true
      noteVar(found, dark ? 'dark' : 'light', d[1], d[2], from)
    }
  }
  if (!any) for (const d of clean.matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
    any = true
    noteVar(found, 'light', d[1], d[2], from)
  }
  // SCSS and Less variables, for projects without custom properties.
  if (!any) for (const d of clean.matchAll(/^\s*([$@][\w-]+)\s*:\s*([^;]+);/gm)) noteVar(found, /dark/i.test(d[1]) ? 'dark' : 'light', d[1].replace(/[-_]?dark[-_]?/i, ''), d[2], from)
}

/** Walk a tokens object (Style Dictionary, Tokens Studio, a Tailwind colors map). */
function readJson(data: unknown, found: Found, from: string, path: string[] = [], mode: Mode = 'light') {
  if (!data || typeof data !== 'object') return
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    const here = [...path, k]
    const m: Mode = /^dark$/i.test(k) ? 'dark' : /^light$/i.test(k) ? 'light' : mode
    const name = () => here.filter((p) => !/^(dark|light)$/i.test(p)).join('-').replace(/-(default|DEFAULT)$/, '')
    if (v && typeof v === 'object' && ('value' in v || '$value' in v)) {
      const val = (v as { value?: unknown; $value?: unknown }).$value ?? (v as { value?: unknown }).value
      if (typeof val === 'string' || typeof val === 'number') noteVar(found, m, name(), String(val), from)
    } else if (typeof v === 'string' || typeof v === 'number') {
      noteVar(found, m, name(), String(v), from)
    } else readJson(v, found, from, here, m)
  }
}

/* ---------- Tailwind config: a forgiving reader for its object literal ---------- */

type JsValue = string | number | JsValue[] | { [k: string]: JsValue } | undefined

/**
 * Reads the plain parts of a JS object literal: strings, numbers, arrays and objects. Anything
 * else (a function call, a spread, an import) is skipped, so a config file needn't run.
 */
function jsLiteral(src: string, start: number): { value: JsValue; end: number } {
  let i = start
  const ws = () => {
    for (;;) {
      while (i < src.length && /\s/.test(src[i])) i++
      if (src.startsWith('//', i)) i = src.indexOf('\n', i) < 0 ? src.length : src.indexOf('\n', i)
      else if (src.startsWith('/*', i)) i = src.indexOf('*/', i) < 0 ? src.length : src.indexOf('*/', i) + 2
      else return
    }
  }
  const skip = () => {
    // Skip one expression we can't read, up to the next comma or closing bracket at this depth.
    let depth = 0
    for (; i < src.length; i++) {
      const c = src[i]
      if (c === '"' || c === "'" || c === '`') str()
      if (c === '(' || c === '[' || c === '{') depth++
      else if (c === ')' || c === ']' || c === '}') {
        if (depth === 0) return
        depth--
      } else if (c === ',' && depth === 0) return
    }
  }
  const str = (): string => {
    const q = src[i++]
    let out = ''
    while (i < src.length && src[i] !== q) {
      if (src[i] === '\\') i++
      out += src[i++]
    }
    i++
    return out
  }
  const value = (): JsValue => {
    ws()
    const c = src[i]
    if (c === '{') {
      i++
      const obj: Record<string, JsValue> = {}
      for (;;) {
        ws()
        if (src[i] === '}') { i++; return obj }
        if (i >= src.length) return obj
        let key: string
        if (src.startsWith('...', i)) { skip(); if (src[i] === ',') i++; continue }
        if (src[i] === '"' || src[i] === "'") key = str()
        else if (src[i] === '[') { skip(); if (src[i] === ',') i++; continue }
        else {
          const m = src.slice(i).match(/^[\w$-]+/)
          if (!m) { skip(); if (src[i] === ',') i++; continue }
          key = m[0]
          i += key.length
        }
        ws()
        if (src[i] === ':') {
          i++
          obj[key] = value()
        } else if (src[i] === '(') { // a method: skip it
          skip()
        }
        ws()
        if (src[i] === ',') i++
      }
    }
    if (c === '[') {
      i++
      const arr: JsValue[] = []
      for (;;) {
        ws()
        if (src[i] === ']') { i++; return arr }
        if (i >= src.length) return arr
        arr.push(value())
        ws()
        if (src[i] === ',') i++
      }
    }
    if (c === '"' || c === "'") return str()
    if (c === '`') {
      const s = str()
      return s.includes('${') ? undefined : s
    }
    const n = src.slice(i).match(/^-?\d+(\.\d+)?(?![\w.])/)
    if (n) { i += n[0].length; return Number(n[0]) }
    skip()
    return undefined
  }
  const v = value()
  return { value: v, end: i }
}

/** The value after `key:` wherever it first appears, read as a literal. */
function findKey(src: string, key: string): JsValue[] {
  const out: JsValue[] = []
  for (const m of src.matchAll(new RegExp(`(^|[\\s,{])['"]?${key}['"]?\\s*:\\s*`, 'g'))) out.push(jsLiteral(src, m.index! + m[0].length).value)
  return out
}

/** A Tailwind colour scale ({50, 100, …, DEFAULT}) collapses to the one shade that stands for it. */
function collapse(v: JsValue): JsValue {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return v
  const keys = Object.keys(v)
  const shades = keys.filter((k) => /^\d+$/.test(k))
  const rest = keys.filter((k) => !/^(\d+|DEFAULT)$/.test(k))
  if (!shades.length) return Object.fromEntries(keys.map((k) => [k, collapse(v[k])]))
  const shade = v.DEFAULT ?? v['600'] ?? v['500'] ?? v[shades[Math.floor(shades.length / 2)]]
  // Named parts beside the scale, like foreground, stay as they are.
  return rest.length ? { DEFAULT: shade, ...Object.fromEntries(rest.map((k) => [k, collapse(v[k])])) } : shade
}

const fontList = (v: JsValue) => (Array.isArray(v) ? (v.find((x) => Array.isArray(x)) as JsValue[] | undefined) ?? v : [v]).filter((x): x is string => typeof x === 'string').map((f) => (/\s/.test(f) && !/^['"]/.test(f) ? `'${f}'` : f)).join(', ')

function readTailwind(text: string, found: Found, from: string) {
  const tokens: Record<string, JsValue> = {}
  const colors = Object.assign({}, ...findKey(text, 'colors').map(collapse).filter((c) => c && typeof c === 'object' && !Array.isArray(c)))
  if (Object.keys(colors).length) tokens.colors = colors
  const radius = Object.assign({}, ...findKey(text, 'borderRadius').filter((c) => c && typeof c === 'object' && !Array.isArray(c)))
  if (Object.keys(radius).length) tokens.radius = radius
  const fonts = findKey(text, 'fontFamily').find((c) => c && typeof c === 'object' && !Array.isArray(c)) as Record<string, JsValue> | undefined
  const sans = fonts && (fonts.sans ?? fonts.body ?? fonts.base ?? Object.values(fonts)[0])
  if (sans) tokens.font = fontList(sans)
  readJson(tokens, found, from)
}

/* ---------- The theme.json template an agent fills in ---------- */

export const THEME_FORMAT = 'icon-legend-theme/1'

/** What every colour means, for the template and the agent prompt. */
const COLOR_HELP: Record<keyof ThemeColors, string> = {
  background: 'the page behind everything',
  surface: 'cards, panels, list groups',
  raised: 'things lifted off a surface: menus, popovers, tiles',
  text: 'body text',
  textMuted: 'secondary text',
  textFaint: 'placeholders, disabled text',
  accent: 'the brand or primary colour',
  onAccent: 'text and icons on an accent fill',
  danger: 'errors, destructive actions',
  success: 'success states',
  warning: 'warnings',
}

const blankColors = () => Object.fromEntries(COLOR_FIELDS.map((f) => [f.key, ''])) as Record<keyof ThemeColors, string>

/** The empty theme.json: fill what the project has, leave "" or null for what it doesn't. */
export function themeTemplate(name = '') {
  return {
    format: THEME_FORMAT,
    name,
    light: blankColors(),
    dark: blankColors(),
    radius: null as number | null,
    font: '',
    sizes: Object.fromEntries(SIZE_ROLES.map((r) => [r, null])) as Record<SizeRole, number | null>,
    sources: {} as Record<string, string>,
  }
}

export const templateText = (name = '') => JSON.stringify(themeTemplate(name), null, 2) + '\n'

/** A prompt to paste into any coding agent working in the app's repo. */
export function agentPrompt(library?: string): string {
  const colors = COLOR_FIELDS.map((f) => `- ${f.key}: ${COLOR_HELP[f.key]}`).join('\n')
  const roles = SIZE_ROLES.map((r) => `- ${r}: ${ROLE_USE[r]}`).join('\n')
  return `Fill in an Icon Legend theme from this codebase, so icons can be drawn and previewed in this app's own look${library ? ` (library "${library}")` : ''}.

Read the project; don't guess. Look in CSS custom properties (globals.css, :root and .dark blocks), Tailwind v4 @theme blocks, tailwind.config.* theme.extend, design-token JSON, or a theme object in code (MUI, Chakra, styled-components). For icon sizes, search how icons are sized today: size={...}, h-4 w-4 or size-5 classes, width="20", an Icon component's size prop. Tailwind h-4 is 16 px, h-5 20, h-6 24.

Write theme.json in the repo root with exactly this shape:

${templateText()}
Colours, each with a light and a dark value (any CSS colour: hex, rgb(), hsl(), oklch()):
${colors}

radius: the card corner radius in px (0.75rem is 12).
font: the body font-family list.
sizes: icon size in px for each role, growing from xs to xl:
${roles}

Rules:
- Use values the project really uses. Resolve var(--x) and hsl(var(--x)) to the colour itself.
- If the app has no dark mode, copy the light values only where they'd also work on dark, and leave the rest "".
- Leave "" or null for anything you can't find. Icon Legend keeps its defaults there.
- In sources, note where each value came from, like "light.accent": "app/globals.css --primary".
- Don't add other keys.

Then tell me what you filled, what you left empty, and anything you weren't sure of. If the Icon Legend MCP server is connected, save it with its import_theme tool${library ? ` and library "${library}"` : ''} instead of me importing the file.`
}

const TOP_KEYS = ['format', '$schema', 'name', 'light', 'dark', 'radius', 'font', 'sizes', 'sources', 'notes', 'id']

const isThemeFile = (o: Record<string, unknown>) =>
  (typeof o.format === 'string' && o.format.startsWith('icon-legend-theme')) ||
  (['light', 'dark'].some((m) => o[m] && typeof o[m] === 'object' && Object.keys(o[m] as object).some((k) => COLOR_FIELDS.some((f) => f.key === k))) &&
    Object.keys(o).every((k) => TOP_KEYS.includes(k)))

/**
 * Check a filled theme.json strictly and note what it gives. Blank values are fine (they keep
 * the default); wrong ones throw, every problem in one message, with the field named.
 */
function readThemeFile(o: Record<string, unknown>, found: Found, from: string) {
  const problems: string[] = []
  for (const k of Object.keys(o)) if (!TOP_KEYS.includes(k)) problems.push(`"${k}" isn't part of a theme file (use ${TOP_KEYS.slice(2, 9).join(', ')})`)
  if (typeof o.format === 'string' && o.format !== THEME_FORMAT) problems.push(`format is "${o.format}"; this app reads ${THEME_FORMAT}`)
  const blank = (v: unknown) => v === undefined || v === null || v === ''
  const src = (o.sources && typeof o.sources === 'object' ? o.sources : {}) as Record<string, unknown>
  const note = (key: string) => (found.sources[key] = typeof src[key] === 'string' ? `${from}: ${String(src[key]).slice(0, 120)}` : from)
  for (const mode of ['light', 'dark'] as Mode[]) {
    const given = o[mode]
    if (blank(given)) continue
    if (typeof given !== 'object' || Array.isArray(given)) { problems.push(`${mode} must be an object of colours`); continue }
    for (const [k, v] of Object.entries(given as Record<string, unknown>)) {
      if (!COLOR_FIELDS.some((f) => f.key === k)) problems.push(`${mode}.${k} isn't a theme colour (use ${COLOR_FIELDS.map((f) => f.key).join(', ')})`)
      else if (blank(v)) continue
      else if (typeof v !== 'string' || !asColor(v)) problems.push(`${mode}.${k} is ${JSON.stringify(v)}, which isn't a CSS colour${typeof v === 'string' && /var\(/.test(v) ? '; resolve the variable to its value' : ''}`)
      else { found[mode][k as keyof ThemeColors] = asColor(v)!; note(`${mode}.${k}`) }
    }
  }
  if (!blank(o.radius)) {
    const r = typeof o.radius === 'string' ? toPx(o.radius) : o.radius
    if (typeof r !== 'number' || !(r >= 0 && r <= 48)) problems.push(`radius is ${JSON.stringify(o.radius)}; give the card radius in px, 0 to 48`)
    else { found.radius = r; note('radius') }
  }
  if (!blank(o.font)) {
    if (typeof o.font !== 'string' || !cleanFont(o.font)) problems.push('font must be a CSS font-family list, like "Inter, sans-serif"')
    else { found.font = cleanFont(o.font); note('font') }
  }
  if (!blank(o.sizes)) {
    if (typeof o.sizes !== 'object' || Array.isArray(o.sizes)) problems.push('sizes must be an object like {"sm": 16, "md": 20}')
    else for (const [k, v] of Object.entries(o.sizes as Record<string, unknown>)) {
      if (!(SIZE_ROLES as readonly string[]).includes(k)) problems.push(`sizes.${k} isn't a role (use ${SIZE_ROLES.join(', ')})`)
      else if (blank(v)) continue
      else if (typeof v !== 'number' || !(v >= 6 && v <= 256)) problems.push(`sizes.${k} is ${JSON.stringify(v)}; give px from 6 to 256`)
      else { found.sizes[k as SizeRole] = v; note(`sizes.${k}`) }
    }
  }
  if (typeof o.name === 'string' && o.name.trim()) found.name = o.name.trim()
  if (problems.length) throw new Error(`${from} has ${problems.length === 1 ? 'a problem' : `${problems.length} problems`}: ${problems.join('; ')}.`)
}

/* ---------- Putting it together ---------- */

export type CodeKind = 'theme file' | 'tokens' | 'Tailwind config' | 'CSS'
export type CodeInput = { name?: string; text: string }

/** Where a JSON.parse error happened, as a line and column, when the engine says. */
function jsonError(text: string, e: Error, from: string): Error {
  const at = e.message.match(/position (\d+)/)
  if (!at) return new Error(`${from} looks like JSON but doesn't parse: ${e.message}`)
  const before = text.slice(0, Number(at[1]))
  const line = before.split('\n').length
  return new Error(`${from} looks like JSON but doesn't parse at line ${line}, column ${before.length - before.lastIndexOf('\n')}.`)
}

function kindOf(text: string): CodeKind | 'json' {
  const t = text.trim()
  if (t.startsWith('{') || t.startsWith('[')) return 'json'
  if (/module\.exports|export\s+default|defineConfig|satisfies\s+Config|const\s+\w+\s*(:\s*Config\s*)?=\s*\{/.test(t) && /\b(colors|borderRadius|fontFamily)\s*:/.test(t)) return 'Tailwind config'
  return 'CSS'
}

export type FromCode = {
  theme: Theme
  /** One line per input, like "globals.css: CSS". */
  read: string[]
  /** Fields that came from the code, by label. */
  filled: string[]
  /** Fields not found, which keep the base theme's value. */
  kept: string[]
  /** Where each field came from, keyed like "light.accent". */
  sources: Record<string, string>
}

/**
 * A theme from one or more files of the project's code, laid over `base`. Throws with a clear
 * message when an input can't be read or a theme file has wrong values.
 */
export function themeFromCode(inputs: CodeInput[] | string, base: Theme): FromCode {
  const list = (typeof inputs === 'string' ? [{ text: inputs }] : inputs).filter((x) => x.text.trim())
  if (!list.length) throw new Error('Paste or drop some CSS, a Tailwind config, a tokens file or a filled theme.json first.')
  const found = emptyFound()
  const read: string[] = []
  list.forEach((input, n) => {
    const from = input.name || (list.length > 1 ? `Paste ${n + 1}` : 'What you pasted')
    let kind = kindOf(input.text)
    if (kind === 'json') {
      let data: unknown
      try {
        data = JSON.parse(input.text)
      } catch (e) {
        throw jsonError(input.text, e as Error, from)
      }
      if (data && typeof data === 'object' && !Array.isArray(data) && isThemeFile(data as Record<string, unknown>)) {
        kind = 'theme file'
        readThemeFile(data as Record<string, unknown>, found, from)
      } else {
        kind = 'tokens'
        readJson(data, found, from)
      }
    } else if (kind === 'Tailwind config') readTailwind(input.text, found, from)
    else readCss(input.text, found, from)
    read.push(`${from}: ${kind}`)
  })

  const filled: string[] = []
  const kept: string[] = []
  for (const f of COLOR_FIELDS)
    for (const m of ['light', 'dark'] as Mode[]) (found[m][f.key] ? filled : kept).push(`${f.label} (${m})`)
  for (const r of SIZE_ROLES) (found.sizes[r] !== undefined ? filled : kept).push(`${ROLE_LABEL[r]} icon size`)
  ;(found.radius !== undefined ? filled : kept).push('Corner radius')
  ;(found.font ? filled : kept).push('Font')
  if (!filled.length) throw new Error('Found no colours, radius, font or icon sizes in that. It reads CSS custom properties (--name: value), Tailwind configs and @theme blocks, SCSS variables, JSON tokens and theme.json.')

  const theme = checkTheme(
    {
      name: found.name ?? base.name,
      light: { ...base.light, ...found.light },
      dark: { ...base.dark, ...found.dark },
      sizes: fixSizes({ ...base.sizes, ...found.sizes }, found.sizes),
      radius: found.radius !== undefined ? Math.min(48, found.radius) : base.radius,
      font: found.font || base.font,
    },
    base,
  )
  return { theme, read, filled, kept, sources: found.sources }
}

/**
 * Found sizes win; a default that would break the order from xs to xl moves to sit beside
 * its found neighbour, so a project with 14 px small icons doesn't fail on the default xs.
 */
function fixSizes(sizes: Record<SizeRole, number>, found: Partial<Record<SizeRole, number>>): Record<SizeRole, number> {
  const out = { ...sizes }
  for (let i = 1; i < SIZE_ROLES.length; i++) {
    const r = SIZE_ROLES[i]
    if (out[r] < out[SIZE_ROLES[i - 1]] && found[r] === undefined) out[r] = out[SIZE_ROLES[i - 1]]
  }
  for (let i = SIZE_ROLES.length - 2; i >= 0; i--) {
    const r = SIZE_ROLES[i]
    if (out[r] > out[SIZE_ROLES[i + 1]] && found[r] === undefined) out[r] = out[SIZE_ROLES[i + 1]]
  }
  return out
}

/** The older one-paste reader, kept for callers that want only the theme and what was filled. */
export function themeFromText(text: string, base: Theme): { theme: Theme; filled: string[] } {
  const r = themeFromCode(text, base)
  return { theme: r.theme, filled: r.filled }
}
