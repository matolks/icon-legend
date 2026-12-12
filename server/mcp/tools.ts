import { checkShapes } from '../../src/core/checks'
import { svgFor, slug } from '../../src/core/export'
import { newIcon, uid, shapesFor, sizesOf, styleSizes, styleStroke, withShapes, withStyleSizes, type Icon, type Library, type LibraryStyle } from '../../src/core/model'
import { markedFine, styleFit } from '../../src/core/fit'
import { lookHint, mergeLook, notesHint, restyleLibrary, type LookField } from '../../src/core/look'
import { referencesOf } from '../../src/core/siblings'
import { findRepeat, grouped, lookAlike, rootId } from '../../src/core/repeats'
import { applyOps, describeShapes, OP_NAMES, withStroke, type Op } from '../../src/core/ops'
import { rasterize, toPng } from '../../src/core/render'
import { SPECS } from '../../src/core/shapes'
import { checkTheme, COLOR_FIELDS, newThemeId, ROLE_USE, SIZE_ROLES, themesOf, type Theme } from '../../src/core/theme'
import { THEME_FORMAT, templateText, themeFromCode } from '../../src/core/themeImport'
import { contrastIssues } from '../../src/core/palette'
import { cleanUsage, PLACE_LABEL, PLACES, SELECTED, usageMarkdown, usageOf, usageTheme, type Place } from '../../src/core/usage'
import { renderThemePng } from '../../src/core/themeRender'
import SETUP_SKILL from '../../skills/icon-theme-setup/SKILL.md?raw'
import DESIGN_SKILL from '../../skills/icon-design/SKILL.md?raw'
import GUIDE_SKILL from '../../skills/icon-guidelines/SKILL.md?raw'
import { SYSTEM } from '../prompt'
import { pickLibrary, type Store } from './store'

export type { Store }

/**
 * The MCP server's tools, as plain functions over a library file, so tests run them without
 * stdio. Every change goes through the same ops and checks as the editor and the agent.
 */

export type Content = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: 'image/png' }
export type ToolResult = { content: Content[]; isError?: boolean }
export type Tool = { name: string; description: string; inputSchema: Record<string, unknown>; run: (args: Record<string, unknown>, store: Store) => ToolResult }

type Deflate = (b: Uint8Array) => Uint8Array

function base64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

/** The editor's own notes on the canvas, shapes and ops, shared with the agent's prompt. */
const section = (title: string) => SYSTEM.split('\n# ').find((s) => s.startsWith(title))?.slice(title.length).trim() ?? ''
export const INSTRUCTIONS = `Icon Legend keeps libraries of small UI icons as editable vector shapes in JSON files. There can be several libraries, each with its own icons, style and themes: list_libraries shows them, and every other tool takes an optional library (id or name). Read icons with list_icons and get_icon, look at an icon with view_icon, and change it with edit_icon, which takes the same JSON edit ops as the app. Never write SVG by hand; export_svgs produces it.

The library also has an icon style (its drawing sizes and strokes, set_style; its corner radius, line ends, outline or filled, clear space and detail, set_look) and themes for the preview (colours, radius, font and icon size per role; get_theme, set_theme, render_theme). To match a project's own UI, follow the setup_theme prompt: read the project, fill theme_template, show the user, and once they agree save it with import_theme. A locked style can only be changed in the app. Once the person is set up, open_app starts the app and gives its address. When you draw, follow the draw_icons prompt: match the reference icons that list_icons names, keep to the design rules below, check each icon at real size with view_icon, and fix what check_icon reports under Style fit. The icon_guidelines prompt explains the craft rules behind those checks. Before a batch, run check_names and skip what the library already has; create_icon refuses repeats, and variant_of makes a variation on purpose (Bell off of Bell). Follow the person's notes on the library (About this library, Style notes) that come with the style; only they change them, in the app.

When you place an icon in an app's code, call get_usage with the place (button, nav, list and so on) and use the size it gives, with its rules on tap area, label gap, colour and accessible names. Never pick a size by eye or scale an icon to an in-between size.

Canvas:
${section('Canvas')}

Design rules:
${section('Design rules')}`

/** MCP prompts: the theme setup and drawing skills, for clients that offer server prompts. */
export const PROMPTS = [
  {
    name: 'setup_theme',
    description: "Read this project's colours, radius, font, icon sizes and current icon set, propose a matching Icon Legend theme and style, and save them once you agree.",
    text: SETUP_SKILL.replace(/^---[\s\S]*?---\s*/, ''),
  },
  {
    name: 'draw_icons',
    description: 'Draw new icons, or fix old ones, so they match the library: learn its style and references, plan, draw, check at real size, fix.',
    text: DESIGN_SKILL.replace(/^---[\s\S]*?---\s*/, ''),
  },
  {
    name: 'icon_guidelines',
    description: 'The craft rules well-made icon sets share (keylines, overshoot, stroke and corners, gaps, grid, balance), and which check catches each.',
    text: GUIDE_SKILL.replace(/^---[\s\S]*?---\s*/, ''),
  },
]

const text = (t: string): ToolResult => ({ content: [{ type: 'text', text: t }] })
const oops = (t: string): ToolResult => ({ content: [{ type: 'text', text: t }], isError: true })
const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

function find(lib: Library, id: unknown): Icon {
  const key = String(id ?? '')
  const icon = lib.icons.find((i) => i.id === key) ?? lib.icons.find((i) => i.name.toLowerCase() === key.toLowerCase())
  if (!icon) throw new Error(`No icon "${key}". list_icons shows the ids.`)
  return icon
}

function sizeOf(icon: Icon, v: unknown): number {
  const s = num(v) ?? icon.source
  if (!icon.variants[s]) throw new Error(`"${icon.name}" has no ${s} px drawing. It has ${sizesOf(icon).join(', ')}.`)
  return s
}

function findTheme(lib: Library, key: unknown): Theme {
  const themes = themesOf(lib.style)
  if (key === undefined || key === '') return themes[0]
  const k = String(key)
  const t = themes.find((x) => x.id === k) ?? themes.find((x) => x.name.toLowerCase() === k.toLowerCase())
  if (!t) throw new Error(`No theme "${k}". get_theme lists them.`)
  return t
}

function styleText(style?: LibraryStyle): string {
  const look = lookHint(style, 24, false)
  const notes = notesHint(style)
  return `Drawing sizes and strokes: ${styleSizes(style).map((s) => `${s} px stroke ${styleStroke(style, s)}`).join(', ')}.${look ? ` Look, at 24 px: ${look}` : ''}${notes ? ` ${notes}` : ''}${style?.locked ? ' The style is locked: only the person can change it, in the app.' : ''}`
}

/** How an icon fits the library's style, and the icons to match. */
function fitText(icon: Icon, lib: Library): string {
  const issues = styleFit(icon, lib)
  const refs = referencesOf(lib).filter((r) => r.id !== icon.id)
  const fine = issues.length > 0 && markedFine(lib, icon.id, issues)
  const head = issues.length ? `Style fit: ${issues.map((i) => i.message).join(' ')}${fine ? ' The person marked this icon fine as is, so leave these unless asked.' : ''}` : 'Style fit: matches the library.'
  return refs.length ? `${head} Reference icons to match: ${refs.map((r) => `${r.name} (${r.id})`).join(', ')}.` : head
}

const LOCKED = "This library's style is locked. Only the person can change it, in the app's Style panel; draw to the style as it is."


const LOOK_KEYS = ['corner', 'ends', 'joins', 'paint', 'padding', 'detail'] as const
const LOOK_OK: Record<(typeof LOOK_KEYS)[number], (v: unknown) => boolean> = {
  corner: (v) => typeof v === 'number' && v >= 0 && v <= 12,
  ends: (v) => v === 'round' || v === 'square' || v === 'butt',
  joins: (v) => v === 'round' || v === 'miter' || v === 'bevel',
  paint: (v) => v === 'outline' || v === 'filled',
  padding: (v) => typeof v === 'number' && v >= 0 && v <= 6,
  detail: (v) => v === 'low' || v === 'medium' || v === 'high',
}

function findingsText(icon: Icon, size: number): string {
  const f = checkShapes(shapesFor(icon, size), size, icon.variants[size].strokeWidth)
  return f.length ? `Checks at ${size}:\n${f.map((x) => `- ${x.level}: ${x.message}${x.ids ? ` (${x.ids.join(', ')})` : ''}`).join('\n')}` : `Checks at ${size}: all clear.`
}

const LIB = { type: 'string', description: 'Which library: its id or name, from list_libraries. Can be left out when there is only one, or for the default.' }

const opsSchema = { type: 'array', description: `Edit ops, applied in order. Ops: ${OP_NAMES.join(', ')}. See the ops guide in list_recipes.`, items: { type: 'object' } }

/** Starts the app in the background and says where it is. Only the stdio server can do this. */
export type Launch = () => { url: string; folder: string; again: boolean }

export function makeTools(deflate: Deflate, launch?: Launch): Tool[] {
  return [
    {
      name: 'open_app',
      description:
        "Start the Icon Legend app (npm run dev: the editor plus its Claude helper) in the background and get the address to open, http://localhost:5391. Use it once setup is done, or when the person wants to see or edit icons by hand. If the app is already running, nothing new starts and the address is the same. The app keeps its libraries in the browser, so changes made here show after Import… on its Libraries screen, from the library file this server uses.",
      inputSchema: { type: 'object', properties: {} },
      run: (_a, store) => {
        if (!launch) return oops('This server can’t start the app. Run npm run dev in the icon-legend folder, then open http://localhost:5391.')
        const { url, folder, again } = launch()
        const where = store.where?.()
        return text(
          `${again ? 'Already started from here' : `Starting the app from ${folder}`}. Open ${url} in a few seconds; if it was already running, it's there now.${where ? ` To see this server's icons there, use Import… on the Libraries screen and pick ${where}.` : ''}`,
        )
      },
    },
    {
      name: 'list_libraries',
      description: 'List the libraries: id, name, icon count, drawing sizes and saved themes. Each library has its own style and themes, so pick one before changing a theme. Pass its id or name as library to the other tools.',
      inputSchema: { type: 'object', properties: {} },
      run: (_a, store) => {
        const libs = store.load()
        const rows = libs.map((l) => {
          const themes = l.style?.themes ?? []
          return `${l.id}\t${l.name || 'Untitled'}${l.id === store.defaultId ? ' (default)' : ''}\t${l.icons.length} icons\tsizes ${styleSizes(l.style).join('/')}\tthemes: ${themes.map((t) => t.name).join(', ') || 'none saved'}`
        })
        return text([`${libs.length} ${libs.length === 1 ? 'library' : 'libraries'}${store.defaultId ? '' : '. None is the default, so name one with library'}:`, ...rows].join('\n'))
      },
    },
    {
      name: 'create_library',
      description: 'Add an empty library. Optionally start it with the drawing sizes, strokes and themes of another library (copy_style_from).',
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, copy_style_from: { type: 'string', description: 'A library id or name.' } }, required: ['name'] },
      run: (a, store) => {
        const name = str(a.name)?.trim()
        if (!name) return oops('Give the library a name.')
        if (store.load().some((l) => (l.name ?? '').toLowerCase() === name.toLowerCase())) return oops(`There is already a library called "${name}". Pick another name.`)
        const from = a.copy_style_from === undefined ? undefined : pickLibrary(store, a.copy_style_from)
        const style = from?.style ? { ...structuredClone(from.style), themes: (from.style.themes ?? []).map((t) => ({ ...t, id: newThemeId() })) } : undefined
        const lib: Library = { id: uid(), name, icons: [], ...(style ? { style } : {}) }
        store.save(lib)
        return text(`Added "${name}" as ${lib.id}${from ? `, with the style and themes of ${from.name}` : ''}.`)
      },
    },
    {
      name: 'copy_theme',
      description: 'Copy a preview theme from one library to another. The copy gets a new id; change it there with set_theme.',
      inputSchema: {
        type: 'object',
        properties: { theme: { type: 'string', description: 'The theme id or name.' }, from: { type: 'string', description: 'The library it is in.' }, to: { type: 'string', description: 'The library to copy it to.' } },
        required: ['theme', 'from', 'to'],
      },
      run: (a, store) => {
        const from = pickLibrary(store, a.from)
        const to = pickLibrary(store, a.to)
        if (from.id === to.id) return oops('from and to are the same library.')
        const theme = { ...structuredClone(findTheme(from, a.theme)), id: newThemeId() }
        const own = to.style?.themes ?? []
        if (own.some((t) => t.name.toLowerCase() === theme.name.toLowerCase())) theme.name = `${theme.name} (from ${from.name || from.id})`
        store.save({ ...to, style: { ...to.style, themes: [...own, theme] } })
        return text(`Copied ${theme.name} to ${to.name || to.id} as ${theme.id}.`)
      },
    },
    {
      name: 'list_icons',
      description: 'List the icons in the library: id, name, sizes and tags. Filter by a tag or by words in the name.',
      inputSchema: { type: 'object', properties: { library: LIB, tag: { type: 'string' }, query: { type: 'string' } } },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const q = str(a.query)?.toLowerCase()
        const tag = str(a.tag)
        const rows = grouped(lib.icons.filter((i) => (!tag || i.tags?.includes(tag)) && (!q || i.name.toLowerCase().includes(q))), lib)
        const refs = referencesOf(lib)
        const head = `${lib.name ?? 'Library'}: ${rows.length} of ${lib.icons.length} icons. ${styleText(lib.style)}${refs.length ? ` Reference icons to match first: ${refs.map((r) => `${r.name} (${r.id})`).join(', ')}.` : ''}`
        const of = (i: Icon) => (rootId(i, lib) !== i.id ? `\tvariation of ${rootId(i, lib)}` : '')
        return text([head, ...rows.map((i) => `${i.id}\t${i.name || 'Untitled'}\t${sizesOf(i).join('/')}\t${(i.tags ?? []).join(', ')}${of(i)}`)].join('\n'))
      },
    },
    {
      name: 'get_icon',
      description: 'One icon at one size: its shapes (ids, kinds, boxes, outlines), stroke width, finished SVG and check results. Defaults to its main size.',
      inputSchema: { type: 'object', properties: { library: LIB, id: { type: 'string', description: 'Icon id or exact name' }, size: { type: 'number' } }, required: ['id'] },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const icon = find(lib, a.id)
        const size = sizeOf(icon, a.size)
        const v = icon.variants[size]
        return text(
          [
            `${icon.name} (${icon.id}) at ${size} px, stroke ${v.strokeWidth}. Main size ${icon.source}${v.shapes === null ? '; this size copies it' : ''}. Tags: ${(icon.tags ?? []).join(', ') || 'none'}.`,
            `Shapes, bottom to top:\n${JSON.stringify(describeShapes(shapesFor(icon, size)))}`,
            findingsText(icon, size),
            `SVG:\n${svgFor(icon, size, lib.style)}`,
          ].join('\n\n'),
        )
      },
    },
    {
      name: 'view_icon',
      description: 'A PNG of one icon at one size, enlarged with a faint pixel grid, to judge how it looks.',
      inputSchema: { type: 'object', properties: { library: LIB, id: { type: 'string' }, size: { type: 'number' } }, required: ['id'] },
      run: (a, store) => {
        const icon = find(pickLibrary(store, a.library), a.id)
        const size = sizeOf(icon, a.size)
        const scale = size <= 24 ? 12 : Math.max(2, Math.round(288 / size))
        const png = toPng(rasterize(shapesFor(icon, size).filter((s) => !s.hidden), size, icon.variants[size].strokeWidth, scale), deflate, scale)
        return { content: [{ type: 'image', data: base64(png), mimeType: 'image/png' }, { type: 'text', text: `${icon.name} at ${size} px, shown ${scale}x.` }] }
      },
    },
    {
      name: 'create_icon',
      description:
        "Add a new icon in the library's sizes and strokes, optionally drawn with edit ops (usually add ops) at one size. Returns its id and check results. Refused when the library already has it: the same or a near name (trash/delete, settings/gear), or a drawing that looks almost the same. Pass variant_of to make a variation of an icon on purpose (Bell off of Bell): it's grouped under it and not checked against it. Pass make_anyway only when the user wants a second one.",
      inputSchema: {
        type: 'object',
        properties: {
          library: LIB,
          name: { type: 'string' },
          tags: { type: 'array', items: { type: 'string' } },
          size: { type: 'number', description: 'The size the ops draw at; it becomes the main drawing.' },
          ops: opsSchema,
          variant_of: { type: 'string', description: 'Id or exact name of the icon this is a variation of.' },
          make_anyway: { type: 'boolean', description: 'Add it even if the library already has a same or near one.' },
        },
        required: ['name'],
      },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const name = str(a.name)?.trim()
        if (!name) return oops('Give the icon a name.')
        const parent = a.variant_of !== undefined ? find(lib, a.variant_of) : undefined
        const anyway = a.make_anyway === true
        const drawn = lib.icons.filter((i) => shapesFor(i, i.source).length)
        const dup = anyway ? null : findRepeat(name, { ...lib, icons: drawn }, { variantOf: parent?.id })
        if (dup) return oops(`Nothing was added: ${dup.why} (${dup.icon.id}). Use that one, pass variant_of: "${dup.icon.id}" for a variation of it, or make_anyway: true if the user wants a second one.`)
        let icon = newIcon(name, lib.style)
        if (parent) icon.variantOf = rootId(parent, lib)
        const tags = Array.isArray(a.tags) ? [...new Set(a.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean))] : []
        if (tags.length) icon.tags = tags
        const size = num(a.size) ?? icon.source
        if (!icon.variants[size]) icon = { ...icon, variants: { ...icon.variants, [size]: { strokeWidth: styleStroke(lib.style, size), shapes: null } } }
        const ops = Array.isArray(a.ops) ? (a.ops as Op[]) : []
        const res = applyOps([], withStroke(ops, icon.variants[size].strokeWidth), size)
        if (res.errors.length) return oops(`Nothing was added:\n- ${res.errors.join('\n- ')}`)
        const twin = anyway || !res.shapes.length ? null : lookAlike(res.shapes, size, icon.variants[size].strokeWidth, { ...lib, icons: drawn }, { variantOf: parent?.id })
        if (twin) return oops(`Nothing was added: ${twin.why} (${twin.icon.id}). Draw it differently, pass variant_of: "${twin.icon.id}" for a variation of it, or make_anyway: true.`)
        if (res.shapes.length) icon = withShapes(icon, size, res.shapes)
        // A variation sits right after its group; anything else goes on top.
        const at = parent ? lib.icons.findIndex((i) => i.id === parent.id) + 1 : 0
        store.save({ ...lib, icons: [...lib.icons.slice(0, at), icon, ...lib.icons.slice(at)] })
        return text(`Added "${name}" as ${icon.id}${parent ? `, a variation of ${parent.name}` : ''}.\n${findingsText(icon, size)}\n${fitText(icon, lib)}`)
      },
    },
    {
      name: 'check_names',
      description: "Before drawing a batch: which of these names the library already has, by the same or a near name (trash/delete, settings/gear, typos). Skip those, or ask the user.",
      inputSchema: { type: 'object', properties: { library: LIB, names: { type: 'array', items: { type: 'string' } } }, required: ['names'] },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const names = Array.isArray(a.names) ? a.names.filter((n): n is string => typeof n === 'string' && !!n.trim()) : []
        if (!names.length) return oops('Send a list of names.')
        const drawn = { ...lib, icons: lib.icons.filter((i) => shapesFor(i, i.source).length) }
        const lines = names.map((n) => {
          const r = findRepeat(n, drawn)
          return r ? `${n}: already here as ${r.icon.name} (${r.icon.id})${r.kind === 'near' ? ', a near name' : ''}` : `${n}: new`
        })
        const dups = lines.filter((l) => !l.endsWith(': new')).length
        return text([`${dups} of ${names.length} already here.`, ...lines].join('\n'))
      },
    },
    {
      name: 'edit_icon',
      description: "Change one size of an icon with edit ops. All or nothing: if any op fails, nothing is saved. Editing a size that copies the main drawing gives it its own.",
      inputSchema: { type: 'object', properties: { library: LIB, id: { type: 'string' }, size: { type: 'number' }, ops: opsSchema }, required: ['id', 'ops'] },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const icon = find(lib, a.id)
        const size = sizeOf(icon, a.size)
        if (!Array.isArray(a.ops) || !a.ops.length) return oops('Send at least one op.')
        const sw = icon.variants[size].strokeWidth
        const res = applyOps(shapesFor(icon, size), withStroke(a.ops as Op[], sw), size)
        if (res.errors.length) return oops(`Nothing was saved:\n- ${res.errors.join('\n- ')}`)
        const next = withShapes(icon, size, res.shapes)
        store.save({ ...lib, icons: lib.icons.map((i) => (i.id === icon.id ? next : i)) })
        return text(`Saved ${icon.name} at ${size}${res.added.length ? `; new shape ids ${res.added.join(', ')}` : ''}.\n${findingsText(next, size)}\n${fitText(next, lib)}`)
      },
    },
    {
      name: 'set_icon_info',
      description: "Rename an icon or replace its tags.",
      inputSchema: { type: 'object', properties: { library: LIB, id: { type: 'string' }, name: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }, required: ['id'] },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const icon = find(lib, a.id)
        const name = str(a.name)?.trim() || icon.name
        const tags = Array.isArray(a.tags) ? [...new Set(a.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean))] : icon.tags
        const { tags: _old, ...rest } = icon
        const next: Icon = tags?.length ? { ...rest, name, tags } : { ...rest, name }
        store.save({ ...lib, icons: lib.icons.map((i) => (i.id === icon.id ? next : i)) })
        return text(`${next.name} (${icon.id}): tags ${(next.tags ?? []).join(', ') || 'none'}.`)
      },
    },
    {
      name: 'check_icon',
      description: 'Run the editor checks on an icon at every size, or one: off-canvas ink, edge padding, soft edges, tiny shapes.',
      inputSchema: { type: 'object', properties: { library: LIB, id: { type: 'string' }, size: { type: 'number' } }, required: ['id'] },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const icon = find(lib, a.id)
        const sizes = a.size === undefined ? sizesOf(icon) : [sizeOf(icon, a.size)]
        return text([...sizes.map((s) => findingsText(icon, s)), fitText(icon, lib)].join('\n'))
      },
    },
    {
      name: 'export_svgs',
      description: 'Finished SVG text (currentColor) for icons, every size or one. Returns file names and contents; nothing is written to disk.',
      inputSchema: { type: 'object', properties: { library: LIB, ids: { type: 'array', items: { type: 'string' } }, size: { type: 'number' } } },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const icons = Array.isArray(a.ids) && a.ids.length ? a.ids.map((id) => find(lib, id)) : lib.icons
        const size = num(a.size)
        const files = icons.flatMap((i) => sizesOf(i).filter((s) => size === undefined || s === size).map((s) => `--- ${slug(i.name)}-${s}.svg\n${svgFor(i, s, lib.style)}`))
        return text(files.join('\n') || 'No icons have that size.')
      },
    },
    {
      name: 'get_theme',
      description: "The library's icon style and preview themes. With no id, lists every theme briefly; with an id or name, returns that theme in full as JSON you can edit and pass to set_theme.",
      inputSchema: { type: 'object', properties: { library: LIB, id: { type: 'string', description: 'A theme id or name.' } } },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const own = lib.style?.themes ?? []
        if (a.id !== undefined) return text(JSON.stringify(findTheme(lib, a.id), null, 1))
        const rows = themesOf(lib.style).map((t) => `- ${t.id}: ${t.name} (accent ${t.light.accent} / ${t.dark.accent}, radius ${t.radius}, sizes ${SIZE_ROLES.map((r) => `${r} ${t.sizes[r]}`).join(' ')})`)
        const roles = SIZE_ROLES.map((r) => `${r}: ${ROLE_USE[r]}`).join('; ')
        return text(`${styleText(lib.style)}\n\nThemes${own.length ? '' : ' (only the unsaved starter so far; set_theme adds the first)'}:\n${rows.join('\n')}\n\nColour fields, each with a light and a dark value: ${COLOR_FIELDS.map((f) => f.key).join(', ')}.\nSize roles: ${roles}. get_usage says which role each place in an app takes.`)
      },
    },
    {
      name: 'get_usage',
      description: `Which icon size to use where in an app, and the rules for placing icons (tap area, gap to a label, alignment, colour, accessible names, selected state). With a place, answers that place alone. Sizes come from a theme's size roles: the first theme unless you name one. Places: ${PLACES.map((p) => `${p} (${PLACE_LABEL[p].toLowerCase()})`).join(', ')}.`,
      inputSchema: {
        type: 'object',
        properties: { library: LIB, place: { type: 'string', enum: [...PLACES] }, theme: { type: 'string', description: 'A theme id or name, from get_theme.' } },
      },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const theme = usageTheme(lib.style, typeof a.theme === 'string' ? a.theme : undefined)
        if (a.place === undefined) return text(usageMarkdown(lib.name, lib.style, theme))
        if (typeof a.place !== 'string' || !(PLACES as readonly string[]).includes(a.place)) return oops(`Unknown place. Places: ${PLACES.join(', ')}.`)
        const place = a.place as Place
        const u = usageOf(lib.style)
        const role = u.places[place]
        const lines = [
          `${PLACE_LABEL[place]}: ${role}, ${theme.sizes[role]} px (${theme.name} theme). Export or draw at that size; don't scale.`,
          `Tap area at least ${u.target} × ${u.target} px for an icon-only control. ${u.gap} px between icon and label, icon centred on the label's line.`,
          'Colour with currentColor; 3:1 contrast at least. Icon-only controls need aria-label and a tooltip; decorative icons aria-hidden.',
          ...(u.notes ? [`The person's notes: ${u.notes}`] : []),
        ]
        return text(lines.join('\n'))
      },
    },
    {
      name: 'set_usage',
      description: `Change where icons go: the size role per place, the smallest tap area (px), the gap to a label (px), how a selected icon looks (${SELECTED.join(', ')}) and notes. Give only what changes; null puts a setting back to its default. Show the person the change and get their yes first. Not allowed on a locked library.`,
      inputSchema: {
        type: 'object',
        properties: {
          library: LIB,
          places: { type: 'object', description: 'Role per place, like {"button": "md", "nav": "lg"}.', properties: Object.fromEntries(PLACES.map((p) => [p, { type: ['string', 'null'], enum: [...SIZE_ROLES, null] }])) },
          target: { type: ['number', 'null'] },
          gap: { type: ['number', 'null'] },
          selected: { type: ['string', 'null'], enum: [...SELECTED, null] },
          notes: { type: ['string', 'null'] },
        },
      },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        if (lib.style?.locked) return oops(LOCKED)
        const { library: _l, ...rest } = a
        let usage
        try {
          usage = cleanUsage(rest, lib.style?.usage)
        } catch (e) {
          return oops((e as Error).message)
        }
        const style: LibraryStyle = { ...lib.style, usage }
        if (!usage) delete style.usage
        store.save({ ...lib, style })
        return text(usageMarkdown(lib.name, style))
      },
    },
    {
      name: 'set_theme',
      description: "Add or change a preview theme. Pass only what you're changing; the rest keeps its value (or the starter's, for a new theme). Leave out id to add a theme, or pass an existing id to change it. Colours are any CSS colour.",
      inputSchema: {
        type: 'object',
        properties: {
          library: LIB,
          id: { type: 'string', description: 'An existing theme id to change. Leave out to add a new theme.' },
          name: { type: 'string' },
          light: { type: 'object', description: `Colours for light mode: ${COLOR_FIELDS.map((f) => f.key).join(', ')}.`, additionalProperties: { type: 'string' } },
          dark: { type: 'object', description: 'The same colours for dark mode.', additionalProperties: { type: 'string' } },
          radius: { type: 'number', description: 'Card corner radius in px, 0 to 48.' },
          font: { type: 'string', description: 'A CSS font-family list.' },
          sizes: { type: 'object', description: `Icon size in px for each role: ${SIZE_ROLES.join(', ')}, growing from xs to xl.`, additionalProperties: { type: 'number' } },
        },
      },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const own = lib.style?.themes ?? []
        const id = str(a.id)
        const base = id ? own.find((t) => t.id === id) : undefined
        if (id && !base) return oops(`No saved theme "${id}". Leave out id to add one; get_theme lists the ids.`)
        const theme = checkTheme({ ...a, id: base?.id ?? newThemeId() }, base, lib.style)
        const themes = base ? own.map((t) => (t.id === theme.id ? theme : t)) : [...own, theme]
        store.save({ ...lib, style: { ...lib.style, themes } })
        return text(`${base ? 'Changed' : 'Added'} ${theme.name} (${theme.id}). Check it with render_theme on an icon or two.`)
      },
    },
    {
      name: 'theme_template',
      description: `The empty theme.json (${THEME_FORMAT}) to fill from a project's code, with what each field means. Fill it, then pass it to import_theme.`,
      inputSchema: { type: 'object', properties: {} },
      run: () =>
        text(
          `${templateText()}\nColours, each with a light and a dark value, any CSS colour: ${COLOR_FIELDS.map((f) => f.key).join(', ')}.\nradius: card corner radius in px. font: body font-family list. sizes: icon px per role, growing from xs to xl: ${SIZE_ROLES.map((r) => `${r} (${ROLE_USE[r]})`).join('; ')}.\nLeave "" or null where the project has no value. In sources, note where each value came from, like "light.accent": "app/globals.css --primary".`,
        ),
    },
    {
      name: 'import_theme',
      description:
        "Make a preview theme from the project's own code and save it to a library. Pass the files as they are: CSS with custom properties or a Tailwind v4 @theme block, SCSS variables, design-token JSON, a Tailwind config, or a filled theme.json from theme_template. Several files merge. What isn't found keeps the starter's value (or the theme's, with id). Wrong values in a theme.json come back as one list to fix.",
      inputSchema: {
        type: 'object',
        properties: {
          library: LIB,
          files: { type: 'array', description: 'The files to read, each with its path and full text.', items: { type: 'object', properties: { name: { type: 'string' }, text: { type: 'string' } }, required: ['text'] } },
          id: { type: 'string', description: 'An existing theme id to update. Leave out to add a new theme.' },
          name: { type: 'string', description: "The theme's name. A theme.json's own name is used otherwise." },
        },
        required: ['files'],
      },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const own = lib.style?.themes ?? []
        const id = str(a.id)
        const existing = id ? own.find((t) => t.id === id) : undefined
        if (id && !existing) return oops(`No saved theme "${id}". Leave out id to add one; get_theme lists the ids.`)
        const files = Array.isArray(a.files) ? (a.files as unknown[]).filter((f): f is { name?: unknown; text: string } => !!f && typeof (f as { text?: unknown }).text === 'string') : []
        if (!files.length) return oops('Pass files: [{ name, text }] with the CSS, config, tokens or theme.json to read.')
        const base = existing ?? { ...themesOf(lib.style)[0], id: newThemeId(), name: str(a.name) ?? 'From code' }
        const r = themeFromCode(files.map((f) => ({ name: str(f.name), text: f.text })), base)
        const theme = { ...r.theme, id: base.id, name: str(a.name) ?? r.theme.name }
        const themes = existing ? own.map((t) => (t.id === theme.id ? theme : t)) : [...own, theme]
        store.save({ ...lib, style: { ...lib.style, themes } })
        const issues = (['light', 'dark'] as const).flatMap((m) => contrastIssues(theme[m]).map((i) => `${m}: ${i.what} ${i.ratio}:1, aim for ${i.want}:1`))
        return text(
          [
            `${existing ? 'Updated' : 'Added'} ${theme.name} (${theme.id}) in ${lib.name ?? lib.id}.`,
            `Read ${r.read.join('; ')}.`,
            `Found ${r.filled.length}: ${r.filled.join(', ')}.`,
            r.kept.length ? `Not found, kept the starter's: ${r.kept.join(', ')}. Fill these with set_theme if the project has them.` : '',
            issues.length ? `Low contrast: ${issues.join('; ')}.` : '',
            'Check it with render_theme on an icon or two.',
          ]
            .filter(Boolean)
            .join('\n'),
        )
      },
    },
    {
      name: 'set_style',
      description: "Set the library's drawing sizes and the stroke at each, which every new icon starts with. With update_icons, existing icons get any missing size and these strokes too (their shapes stay as drawn). Themes are kept.",
      inputSchema: {
        type: 'object',
        properties: {
          library: LIB,
          sizes: { type: 'array', items: { type: 'number' }, description: 'Whole px, 8 to 256, like [16, 24].' },
          strokes: { type: 'object', additionalProperties: { type: 'number' }, description: 'Stroke width by size, like {"16": 1.5, "24": 2}. Sizes left out get the default (size / 16, rounded to a quarter).' },
          update_icons: { type: 'boolean' },
        },
        required: ['sizes'],
      },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        if (lib.style?.locked) return oops(LOCKED)
        const raw = Array.isArray(a.sizes) ? a.sizes : []
        const sizes = [...new Set(raw.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 8 && n <= 256))].sort((x, y) => x - y)
        if (!sizes.length || sizes.length !== raw.length) return oops('sizes must be whole px from 8 to 256, each once.')
        const strokes: Record<string, number> = {}
        const given = (a.strokes && typeof a.strokes === 'object' ? a.strokes : {}) as Record<string, unknown>
        for (const s of sizes) {
          const v = given[s]
          if (v === undefined) strokes[s] = styleStroke(undefined, s)
          else if (typeof v !== 'number' || !(v >= 0.25 && v <= s / 4)) return oops(`The stroke at ${s} must be from 0.25 to ${s / 4}.`)
          else strokes[s] = Math.round(v * 100) / 100
        }
        const style: LibraryStyle = { ...lib.style, sizes, strokes }
        const icons =
          a.update_icons === true
            ? lib.icons.map((i) => {
                const grown = withStyleSizes(i, style)
                const variants = { ...grown.variants }
                for (const s of sizes) variants[s] = { ...variants[s], strokeWidth: strokes[s] }
                return { ...grown, variants }
              })
            : lib.icons
        store.save({ ...lib, style, icons })
        return text(`${styleText(style)}${a.update_icons === true ? ` Updated ${icons.length} icons.` : ' Existing icons are unchanged.'}`)
      },
    },
    {
      name: 'set_look',
      description:
        "Set the library's look beyond sizes and strokes: corner radius and clear space at the edge (both in px at 24, scaled for other sizes), line ends and joins, outline or filled, and how much detail to draw. Give only what changes; null clears a setting. With update_icons, existing icons are brought in line (rounded corners get the radius, filled or outline shapes switch, drawings that run into the clear space shrink) and the reply lists any worth checking by eye. Ends and joins change how every icon is drawn and exported.",
      inputSchema: {
        type: 'object',
        properties: {
          library: LIB,
          corner: { type: ['number', 'null'], description: 'Radius of rounded corners at 24 px, 0 to 12. Sharp corners stay sharp.' },
          ends: { type: ['string', 'null'], enum: ['round', 'square', 'butt', null] },
          joins: { type: ['string', 'null'], enum: ['round', 'miter', 'bevel', null] },
          paint: { type: ['string', 'null'], enum: ['outline', 'filled', null], description: 'Small dots stay filled in an outline library.' },
          padding: { type: ['number', 'null'], description: 'Clear space at each edge at 24 px, 0 to 6.' },
          detail: { type: ['string', 'null'], enum: ['low', 'medium', 'high', null], description: 'Guides new drawings only.' },
          update_icons: { type: 'boolean' },
        },
      },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        if (lib.style?.locked) return oops(LOCKED)
        const next: LibraryStyle = {}
        const fields: LookField[] = []
        for (const k of LOOK_KEYS) {
          if (!(k in a)) continue
          const v = a[k]
          if (v !== null && !LOOK_OK[k](v)) return oops(`${k} has a value it can't take. See the tool's settings.`)
          if (v !== null) (next as Record<string, unknown>)[k] = v
          fields.push(k)
        }
        if (!fields.length) return oops('Give at least one of corner, ends, joins, paint, padding or detail.')
        const style = mergeLook(lib.style, next, fields)
        const done = a.update_icons === true ? restyleLibrary(lib, style, fields) : null
        store.save({ ...lib, style, icons: done?.icons ?? lib.icons })
        const check = done?.check.length ? `\nWorth a look:\n${done.check.map((c) => `- ${c.name} (${c.id}): ${c.notes.join(' ')}`).join('\n')}` : ''
        return text(`${styleText(style)}${done ? ` Changed ${done.changed} icons.` : ' Existing icons are unchanged.'}${check}`)
      },
    },
    {
      name: 'render_theme',
      description: 'A PNG of one icon in a theme, light and dark: every role size in the text colour, on a card, on an accent button and in the danger colour. Use it to check a theme or an icon before you finish.',
      inputSchema: { type: 'object', properties: { library: LIB, id: { type: 'string', description: 'The icon id or name.' }, theme: { type: 'string', description: 'A theme id or name; the first theme if left out.' } }, required: ['id'] },
      run: (a, store) => {
        const lib = pickLibrary(store, a.library)
        const icon = find(lib, a.id)
        const { png, note } = renderThemePng(icon, findTheme(lib, a.theme), deflate)
        return { content: [{ type: 'image', data: base64(png), mimeType: 'image/png' }, { type: 'text', text: note }] }
      },
    },
    {
      name: 'list_recipes',
      description: 'The shapes and edit ops the other tools accept: recipe shapes with their settings, the shape kinds for add, and every op.',
      inputSchema: { type: 'object', properties: {} },
      run: () => text(`Recipes: ${Object.keys(SPECS).join(', ')}\n\nShapes:\n${section('Shapes (for "add")')}\n\nOps:\n${section('Ops')}`),
    },
  ]
}

/** Run a tool by name, turning thrown errors into an error result the model can read. */
export function callTool(tools: Tool[], name: string, args: unknown, store: Store): ToolResult {
  const tool = tools.find((t) => t.name === name)
  if (!tool) return oops(`No tool "${name}".`)
  try {
    return tool.run(args && typeof args === 'object' ? (args as Record<string, unknown>) : {}, store)
  } catch (e) {
    return oops((e as Error).message)
  }
}
