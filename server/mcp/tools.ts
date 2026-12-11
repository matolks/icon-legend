import { checkShapes } from '../../src/core/checks'
import { svgFor, slug } from '../../src/core/export'
import { newIcon, shapesFor, sizesOf, styleSizes, styleStroke, withShapes, type Icon, type Library } from '../../src/core/model'
import { applyOps, describeShapes, OP_NAMES, type Op } from '../../src/core/ops'
import { rasterize, toPng } from '../../src/core/render'
import { SPECS } from '../../src/core/shapes'
import { SYSTEM } from '../prompt'

/**
 * The MCP server's tools, as plain functions over a library file, so tests run them without
 * stdio. Every change goes through the same ops and checks as the editor and the agent.
 */

export type Store = { read: () => Library; write: (lib: Library) => void }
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
export const INSTRUCTIONS = `Icon Legend keeps a library of small UI icons as editable vector shapes in a JSON file. Read it with list_icons and get_icon, look at an icon with view_icon, and change it with edit_icon, which takes the same JSON edit ops as the app. Never write SVG by hand; export_svgs produces it.

Canvas:
${section('Canvas')}`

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

function findingsText(icon: Icon, size: number): string {
  const f = checkShapes(shapesFor(icon, size), size, icon.variants[size].strokeWidth)
  return f.length ? `Checks at ${size}:\n${f.map((x) => `- ${x.level}: ${x.message}${x.ids ? ` (${x.ids.join(', ')})` : ''}`).join('\n')}` : `Checks at ${size}: all clear.`
}

const opsSchema = { type: 'array', description: `Edit ops, applied in order. Ops: ${OP_NAMES.join(', ')}. See the ops guide in list_recipes.`, items: { type: 'object' } }

export function makeTools(deflate: Deflate): Tool[] {
  return [
    {
      name: 'list_icons',
      description: 'List the icons in the library: id, name, sizes and tags. Filter by a tag or by words in the name.',
      inputSchema: { type: 'object', properties: { tag: { type: 'string' }, query: { type: 'string' } } },
      run: (a, store) => {
        const lib = store.read()
        const q = str(a.query)?.toLowerCase()
        const tag = str(a.tag)
        const rows = lib.icons.filter((i) => (!tag || i.tags?.includes(tag)) && (!q || i.name.toLowerCase().includes(q)))
        const head = `${lib.name ?? 'Library'}: ${rows.length} of ${lib.icons.length} icons. New icons get sizes ${styleSizes(lib.style).map((s) => `${s} (stroke ${styleStroke(lib.style, s)})`).join(', ')}.`
        return text([head, ...rows.map((i) => `${i.id}\t${i.name || 'Untitled'}\t${sizesOf(i).join('/')}\t${(i.tags ?? []).join(', ')}`)].join('\n'))
      },
    },
    {
      name: 'get_icon',
      description: 'One icon at one size: its shapes (ids, kinds, boxes, outlines), stroke width, finished SVG and check results. Defaults to its main size.',
      inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'Icon id or exact name' }, size: { type: 'number' } }, required: ['id'] },
      run: (a, store) => {
        const icon = find(store.read(), a.id)
        const size = sizeOf(icon, a.size)
        const v = icon.variants[size]
        return text(
          [
            `${icon.name} (${icon.id}) at ${size} px, stroke ${v.strokeWidth}. Main size ${icon.source}${v.shapes === null ? '; this size copies it' : ''}. Tags: ${(icon.tags ?? []).join(', ') || 'none'}.`,
            `Shapes, bottom to top:\n${JSON.stringify(describeShapes(shapesFor(icon, size)))}`,
            findingsText(icon, size),
            `SVG:\n${svgFor(icon, size)}`,
          ].join('\n\n'),
        )
      },
    },
    {
      name: 'view_icon',
      description: 'A PNG of one icon at one size, enlarged with a faint pixel grid, to judge how it looks.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, size: { type: 'number' } }, required: ['id'] },
      run: (a, store) => {
        const icon = find(store.read(), a.id)
        const size = sizeOf(icon, a.size)
        const scale = size <= 24 ? 12 : Math.max(2, Math.round(288 / size))
        const png = toPng(rasterize(shapesFor(icon, size).filter((s) => !s.hidden), size, icon.variants[size].strokeWidth, scale), deflate, scale)
        return { content: [{ type: 'image', data: base64(png), mimeType: 'image/png' }, { type: 'text', text: `${icon.name} at ${size} px, shown ${scale}x.` }] }
      },
    },
    {
      name: 'create_icon',
      description: "Add a new icon in the library's sizes and strokes, optionally drawn with edit ops (usually add ops) at one size. Returns its id and check results.",
      inputSchema: {
        type: 'object',
        properties: { name: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } }, size: { type: 'number', description: 'The size the ops draw at; it becomes the main drawing.' }, ops: opsSchema },
        required: ['name'],
      },
      run: (a, store) => {
        const lib = store.read()
        const name = str(a.name)?.trim()
        if (!name) return oops('Give the icon a name.')
        let icon = newIcon(name, lib.style)
        const tags = Array.isArray(a.tags) ? [...new Set(a.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean))] : []
        if (tags.length) icon.tags = tags
        const size = num(a.size) ?? icon.source
        if (!icon.variants[size]) icon = { ...icon, variants: { ...icon.variants, [size]: { strokeWidth: styleStroke(lib.style, size), shapes: null } } }
        const ops = Array.isArray(a.ops) ? (a.ops as Op[]) : []
        const res = applyOps([], ops.map((o) => (o.op === 'grid' && o.stroke === undefined ? { ...o, stroke: icon.variants[size].strokeWidth } : o)), size)
        if (res.errors.length) return oops(`Nothing was added:\n- ${res.errors.join('\n- ')}`)
        if (res.shapes.length) icon = withShapes(icon, size, res.shapes)
        store.write({ ...lib, icons: [icon, ...lib.icons] })
        return text(`Added "${name}" as ${icon.id}.\n${findingsText(icon, size)}`)
      },
    },
    {
      name: 'edit_icon',
      description: "Change one size of an icon with edit ops. All or nothing: if any op fails, nothing is saved. Editing a size that copies the main drawing gives it its own.",
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, size: { type: 'number' }, ops: opsSchema }, required: ['id', 'ops'] },
      run: (a, store) => {
        const lib = store.read()
        const icon = find(lib, a.id)
        const size = sizeOf(icon, a.size)
        if (!Array.isArray(a.ops) || !a.ops.length) return oops('Send at least one op.')
        const sw = icon.variants[size].strokeWidth
        const res = applyOps(shapesFor(icon, size), (a.ops as Op[]).map((o) => (o.op === 'grid' && o.stroke === undefined ? { ...o, stroke: sw } : o)), size)
        if (res.errors.length) return oops(`Nothing was saved:\n- ${res.errors.join('\n- ')}`)
        const next = withShapes(icon, size, res.shapes)
        store.write({ ...lib, icons: lib.icons.map((i) => (i.id === icon.id ? next : i)) })
        return text(`Saved ${icon.name} at ${size}${res.added.length ? `; new shape ids ${res.added.join(', ')}` : ''}.\n${findingsText(next, size)}`)
      },
    },
    {
      name: 'set_icon_info',
      description: "Rename an icon or replace its tags.",
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } }, required: ['id'] },
      run: (a, store) => {
        const lib = store.read()
        const icon = find(lib, a.id)
        const name = str(a.name)?.trim() || icon.name
        const tags = Array.isArray(a.tags) ? [...new Set(a.tags.filter((t): t is string => typeof t === 'string').map((t) => t.trim()).filter(Boolean))] : icon.tags
        const { tags: _old, ...rest } = icon
        const next: Icon = tags?.length ? { ...rest, name, tags } : { ...rest, name }
        store.write({ ...lib, icons: lib.icons.map((i) => (i.id === icon.id ? next : i)) })
        return text(`${next.name} (${icon.id}): tags ${(next.tags ?? []).join(', ') || 'none'}.`)
      },
    },
    {
      name: 'check_icon',
      description: 'Run the editor checks on an icon at every size, or one: off-canvas ink, edge padding, soft edges, tiny shapes.',
      inputSchema: { type: 'object', properties: { id: { type: 'string' }, size: { type: 'number' } }, required: ['id'] },
      run: (a, store) => {
        const icon = find(store.read(), a.id)
        const sizes = a.size === undefined ? sizesOf(icon) : [sizeOf(icon, a.size)]
        return text(sizes.map((s) => findingsText(icon, s)).join('\n'))
      },
    },
    {
      name: 'export_svgs',
      description: 'Finished SVG text (currentColor) for icons, every size or one. Returns file names and contents; nothing is written to disk.',
      inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } }, size: { type: 'number' } } },
      run: (a, store) => {
        const lib = store.read()
        const icons = Array.isArray(a.ids) && a.ids.length ? a.ids.map((id) => find(lib, id)) : lib.icons
        const size = num(a.size)
        const files = icons.flatMap((i) => sizesOf(i).filter((s) => size === undefined || s === size).map((s) => `--- ${slug(i.name)}-${s}.svg\n${svgFor(i, s)}`))
        return text(files.join('\n') || 'No icons have that size.')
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
