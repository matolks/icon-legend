import type { LibraryStyle } from './model'
import { ROLE_LABEL, SIZE_ROLES, themesOf, type SizeRole, type Theme } from './theme'

/**
 * How the apps that use a library should place its icons: which size role each kind of place
 * takes, the smallest tap area, the gap to a label and how a selected icon looks. Sizes come
 * from the theme's roles, so changing a theme moves every place with it.
 */

export const PLACES = ['inline', 'badge', 'list', 'button', 'input', 'toolbar', 'nav', 'header', 'empty'] as const
export type Place = (typeof PLACES)[number]

export const PLACE_LABEL: Record<Place, string> = {
  inline: 'Inline with text',
  badge: 'Badges and tags',
  list: 'List rows and menus',
  button: 'Buttons',
  input: 'Inputs and search fields',
  toolbar: 'Toolbars',
  nav: 'Tab bars and navigation',
  header: 'Page headers',
  empty: 'Empty states and tiles',
}

export const SELECTED = ['filled', 'accent', 'same'] as const
export type Selected = (typeof SELECTED)[number]
export const SELECTED_LABEL: Record<Selected, string> = {
  filled: 'Filled version, accent colour',
  accent: 'Same icon, accent colour',
  same: 'No change to the icon',
}

export type Usage = {
  /** Size role per place. Missing places take the default. */
  places?: Partial<Record<Place, SizeRole>>
  /** Smallest tap or click area around an icon-only control, in px. */
  target?: number
  /** Space between an icon and its label, in px. */
  gap?: number
  /** How an icon shows it is selected, in tabs and toggles. */
  selected?: Selected
  /** The person's own words on placing icons. */
  notes?: string
}

export const USAGE_DEFAULTS = {
  places: { inline: 'sm', badge: 'xs', list: 'sm', button: 'md', input: 'sm', toolbar: 'md', nav: 'lg', header: 'lg', empty: 'xl' } as Record<Place, SizeRole>,
  target: 44,
  gap: 8,
  selected: 'filled' as Selected,
}

export type FullUsage = { places: Record<Place, SizeRole>; target: number; gap: number; selected: Selected; notes?: string }

/** The library's usage with every gap filled from the defaults. */
export function usageOf(style?: LibraryStyle): FullUsage {
  const u = style?.usage ?? {}
  return {
    places: { ...USAGE_DEFAULTS.places, ...u.places },
    target: u.target ?? USAGE_DEFAULTS.target,
    gap: u.gap ?? USAGE_DEFAULTS.gap,
    selected: u.selected ?? USAGE_DEFAULTS.selected,
    notes: u.notes,
  }
}

const isRole = (v: unknown): v is SizeRole => typeof v === 'string' && (SIZE_ROLES as readonly string[]).includes(v)
const isPlace = (v: string): v is Place => (PLACES as readonly string[]).includes(v)

/**
 * Usage from a form, a file or an agent, keeping only what is valid and differs from the
 * defaults, so a library that never changed anything stores nothing. Throws on bad input.
 */
export function cleanUsage(input: unknown, base?: Usage): Usage | undefined {
  if (input === null) return undefined
  if (!input || typeof input !== 'object') throw new Error('usage must be an object.')
  const a = input as Record<string, unknown>
  const out: Usage = { ...base, places: { ...base?.places } }
  if (a.places !== undefined) {
    if (!a.places || typeof a.places !== 'object') throw new Error('places must be an object like {"button": "md"}.')
    for (const [k, v] of Object.entries(a.places)) {
      if (!isPlace(k)) throw new Error(`Unknown place "${k}". Places: ${PLACES.join(', ')}.`)
      if (v === null) delete out.places![k]
      else if (!isRole(v)) throw new Error(`${k} must be one of ${SIZE_ROLES.join(', ')}.`)
      else out.places![k] = v
    }
  }
  const px = (key: 'target' | 'gap', lo: number, hi: number) => {
    const v = a[key]
    if (v === undefined) return
    if (v === null) delete out[key]
    else if (typeof v !== 'number' || !(v >= lo && v <= hi)) throw new Error(`${key} must be a number from ${lo} to ${hi}.`)
    else out[key] = Math.round(v)
  }
  px('target', 16, 96)
  px('gap', 0, 32)
  if (a.selected !== undefined) {
    if (a.selected === null) delete out.selected
    else if (typeof a.selected !== 'string' || !(SELECTED as readonly string[]).includes(a.selected)) throw new Error(`selected must be one of ${SELECTED.join(', ')}.`)
    else out.selected = a.selected as Selected
  }
  if (a.notes !== undefined) {
    if (a.notes !== null && typeof a.notes !== 'string') throw new Error('notes must be text.')
    const t = typeof a.notes === 'string' ? a.notes.trim().slice(0, 2000) : ''
    if (t) out.notes = t
    else delete out.notes
  }
  // Drop what matches the defaults.
  for (const p of PLACES) if (out.places![p] === USAGE_DEFAULTS.places[p]) delete out.places![p]
  if (!Object.keys(out.places!).length) delete out.places
  if (out.target === USAGE_DEFAULTS.target) delete out.target
  if (out.gap === USAGE_DEFAULTS.gap) delete out.gap
  if (out.selected === USAGE_DEFAULTS.selected) delete out.selected
  return Object.keys(out).length ? out : undefined
}

/** The theme the sizes come from: one by id or name, else the first. */
export function usageTheme(style?: LibraryStyle, theme?: string): Theme {
  const all = themesOf(style)
  const k = theme?.trim().toLowerCase()
  return (k && all.find((t) => t.id.toLowerCase() === k || t.name.toLowerCase() === k)) || all[0]
}

/** The px size for a place, by its role in the theme. */
export function sizeFor(place: Place, style?: LibraryStyle, theme?: Theme): number {
  return (theme ?? usageTheme(style)).sizes[usageOf(style).places[place]]
}

/** The rules that don't change per library, in plain words. */
export function usageRules(u: FullUsage): string[] {
  return [
    `Give every icon-only control a tap or click area of at least ${u.target} × ${u.target} px, even when the icon is smaller. Pad the button, don't scale the icon.`,
    'Use the library\'s own sizes. Never stretch an icon to an in-between size; pick the role for the place instead.',
    `Keep ${u.gap} px between an icon and its label, and centre the icon on the label's line (the middle of the capital letters), not on the baseline.`,
    'Colour icons with currentColor so they follow the text colour. Keep at least 3:1 contrast with the background, 4.5:1 when the icon is the only thing that carries meaning.',
    'Pair an icon with a visible label unless the meaning is universal (close, search, menu, back) or space is tight. An icon-only control needs an accessible name (aria-label) and a tooltip on hover. Decorative icons get aria-hidden.',
    u.selected === 'filled'
      ? 'Show the selected tab or toggle with the filled version of the icon in the accent colour, and the outline version when not selected. Don\'t rely on colour alone.'
      : u.selected === 'accent'
        ? 'Show the selected tab or toggle by colouring its icon and label with the accent colour; keep the icon itself the same. Add a second cue, like weight or an indicator bar.'
        : 'Don\'t change the icon for the selected state; mark it with the label, an indicator or the background.',
    'Use one icon for one meaning across the app.',
  ]
}

/** Where each place stands: role, px and the role's name. */
export function usageRows(style?: LibraryStyle, theme?: Theme) {
  const u = usageOf(style)
  const t = theme ?? usageTheme(style)
  return PLACES.map((p) => ({ place: p, label: PLACE_LABEL[p], role: u.places[p], px: t.sizes[u.places[p]] }))
}

/** The usage guide as Markdown, for usage.md next to the SVGs and for the MCP. */
export function usageMarkdown(name: string | undefined, style?: LibraryStyle, theme?: Theme): string {
  const t = theme ?? usageTheme(style)
  const u = usageOf(style)
  const rows = usageRows(style, t).map((r) => `| ${r.label} | ${r.role} (${ROLE_LABEL[r.role].toLowerCase()}) | ${r.px} px |`)
  const roles = SIZE_ROLES.map((r) => `${r} ${t.sizes[r]} px`).join(', ')
  return [
    `# Using ${name || 'these icons'}`,
    '',
    `Sizes from the ${t.name} theme: ${roles}.`,
    '',
    '| Place | Size | px |',
    '| --- | --- | --- |',
    ...rows,
    '',
    '## Rules',
    '',
    ...usageRules(u).map((r) => `- ${r}`),
    ...(u.notes ? ['', '## Notes', '', u.notes] : []),
    '',
  ].join('\n')
}
