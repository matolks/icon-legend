import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { libraryToFile, parseLibrariesFile } from '../../src/core/libraryFile'
import { newIcon, type Library } from '../../src/core/model'
import { fileStore, folderStore, pickLibrary, type Io } from './store'
import { handleLine } from './protocol'
import { INSTRUCTIONS, makeTools, type Store } from './tools'

const tools = makeTools(deflateSync)
/** A store of libraries in memory. lib is the first one, which most tests use alone. */
function memory(start: Library = { icons: [] }, more: Library[] = []): Store & { lib: Library; libs: Library[]; writes: number } {
  const s = {
    libs: [{ id: 'default', ...start }, ...more],
    writes: 0,
    defaultId: 'default',
    get lib() {
      return s.libs[0]
    },
    load: () => structuredClone(s.libs),
    save: (l: Library) => {
      s.libs = s.libs.some((x) => x.id === l.id) ? s.libs.map((x) => (x.id === l.id ? l : x)) : [...s.libs, l]
      s.writes++
    },
  }
  return s
}
const call = (store: Store, name: string, args: unknown, id = 1) => {
  const a = handleLine(JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }), tools, store, 't')
  return a!.result as { content: { type: string; text?: string; data?: string }[]; isError?: boolean }
}
const textOf = (r: { content: { text?: string }[] }) => r.content.map((c) => c.text ?? '').join('\n')

describe('MCP protocol', () => {
  it('initializes, echoing a known protocol version, and lists tools', () => {
    const store = memory()
    const init = handleLine('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}', tools, store, '1')!
    expect(init.result).toMatchObject({ protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'icon-legend' } })
    const odd = handleLine('{"jsonrpc":"2.0","id":2,"method":"initialize","params":{"protocolVersion":"1999-01-01"}}', tools, store, '1')!
    expect((odd.result as { protocolVersion: string }).protocolVersion).toBe('2025-11-25')
    expect(handleLine('{"jsonrpc":"2.0","method":"notifications/initialized"}', tools, store, '1')).toBeNull()
    const list = handleLine('{"jsonrpc":"2.0","id":3,"method":"tools/list"}', tools, store, '1')!.result as { tools: { name: string; inputSchema: unknown }[] }
    expect(list.tools.map((t) => t.name)).toContain('edit_icon')
    expect(list.tools.every((t) => t.inputSchema)).toBe(true)
  })
  it('answers bad input with JSON-RPC errors', () => {
    const store = memory()
    expect(handleLine('{nope', tools, store, '1')!.error?.code).toBe(-32700)
    expect(handleLine('{"jsonrpc":"2.0","id":9,"method":"resources/list"}', tools, store, '1')!.error?.code).toBe(-32601)
    expect(call(store, 'no_such_tool', {}).isError).toBe(true)
  })
})

describe('MCP tools', () => {
  it('creates, edits, checks and exports an icon in the library file', () => {
    const store = memory({ icons: [], style: { sizes: [16, 24, 32] } })
    const made = call(store, 'create_icon', { name: 'Box', tags: ['test'], ops: [{ op: 'add', shape: { kind: 'rect', x: 3, y: 3, w: 10, h: 10, id: 'body' } }] })
    expect(made.isError).toBeFalsy()
    const icon = store.lib.icons[0]
    expect(Object.keys(icon.variants)).toEqual(['16', '24', '32'])
    expect(icon.tags).toEqual(['test'])

    const bad = call(store, 'edit_icon', { id: 'Box', ops: [{ op: 'move', ids: ['body'], dx: 1, dy: 0 }, { op: 'delete', ids: ['ghost'] }] })
    expect(bad.isError).toBe(true)
    expect(store.writes).toBe(1) // all or nothing

    const ok = call(store, 'edit_icon', { id: icon.id, size: 24, ops: [{ op: 'move', ids: ['body'], dx: 0.25, dy: 0 }] })
    expect(textOf(ok)).toMatch(/half pixels/)
    expect(store.lib.icons[0].variants[24].shapes).not.toBeNull()
    expect(textOf(call(store, 'edit_icon', { id: icon.id, size: 24, ops: [{ op: 'grid' }] }))).toMatch(/all clear/)

    expect(textOf(call(store, 'get_icon', { id: 'box' }))).toMatch(/<svg/)
    const view = call(store, 'view_icon', { id: icon.id })
    expect(view.content[0].type).toBe('image')
    expect(textOf(call(store, 'export_svgs', { size: 32 }))).toMatch(/box-32\.svg/)
    expect(textOf(call(store, 'list_icons', { tag: 'test' }))).toMatch(/Box/)
    expect(textOf(call(store, 'get_icon', { id: icon.id, size: 48 }))).toMatch(/no 48 px drawing/)
    call(store, 'set_icon_info', { id: icon.id, name: 'Crate', tags: [] })
    expect(store.lib.icons[0]).toMatchObject({ name: 'Crate' })
    expect(store.lib.icons[0].tags).toBeUndefined()
    expect(textOf(call(store, 'list_recipes', {}))).toMatch(/"op":"grid"/)
  })
})

describe('MCP themes and style', () => {
  const rpc = (store: Store, method: string, params: unknown = {}) => handleLine(JSON.stringify({ jsonrpc: '2.0', id: 7, method, params }), tools, store, 't')!

  it('offers the setup skill as a prompt', () => {
    const store = memory()
    expect(rpc(store, 'initialize').result).toMatchObject({ capabilities: { prompts: {} } })
    const list = rpc(store, 'prompts/list').result as { prompts: { name: string }[] }
    expect(list.prompts.map((p) => p.name)).toEqual(['setup_theme', 'draw_icons', 'icon_guidelines'])
    const got = rpc(store, 'prompts/get', { name: 'setup_theme' }).result as { messages: { content: { text: string } }[] }
    const body = got.messages[0].content.text
    expect(body).toMatch(/^# Set up Icon Legend/)
    expect(body).toMatch(/set_theme/)
    expect(rpc(store, 'prompts/get', { name: 'x' }).error?.code).toBe(-32602)
    const draw = rpc(store, 'prompts/get', { name: 'draw_icons' }).result as { messages: { content: { text: string } }[] }
    expect(draw.messages[0].content.text).toMatch(/^# Draw icons that match the library/)
    expect(INSTRUCTIONS).toMatch(/Design rules:\n- One idea per icon/)
    const guide = rpc(store, 'prompts/get', { name: 'icon_guidelines' }).result as { messages: { content: { text: string } }[] }
    expect(guide.messages[0].content.text).toMatch(/^# Icon craft guidelines/)
    expect(guide.messages[0].content.text).toMatch(/Apache-2.0/)
  })

  it('tells the server which client connected and when it listed the tools', () => {
    const store = memory()
    const seen: string[] = []
    const watch = { client: (n: string) => seen.push(`client ${n}`), listed: () => seen.push('listed') }
    handleLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { clientInfo: { name: 'codex-mcp-client' } } }), tools, store, 't', watch)
    handleLine(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }), tools, store, 't', watch)
    expect(seen).toEqual(['client codex-mcp-client', 'listed'])
  })

  it('starts the app once and says where it is', () => {
    let runs = 0
    const launching = makeTools(deflateSync, () => ({ url: 'http://localhost:5391', folder: '/x/icon-legend', again: runs++ > 0 }))
    const store = { ...memory(), where: () => '/x/my-icons.json' }
    const open = () => (handleLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'open_app', arguments: {} } }), launching, store, 't')!.result as { content: { text: string }[] }).content[0].text
    const first = open()
    expect(first).toContain('Starting the app from /x/icon-legend')
    expect(first).toContain('http://localhost:5391')
    expect(first).toContain('/x/my-icons.json')
    expect(open()).toContain('Already started')
    // A server that can't start processes says how to do it by hand.
    const none = call(memory(), 'open_app', {})
    expect(none.isError).toBe(true)
    expect(textOf(none)).toContain('npm run dev')
  })

  it("shows the person's notes on the library with its style", () => {
    const store = memory({ icons: [], style: { about: 'Icons for a bank', notes: 'No text inside icons' } })
    const t = textOf(call(store, 'get_theme', {}))
    expect(t).toContain('About this library: Icons for a bank.')
    expect(t).toContain('Style notes from the person: No text inside icons.')
  })

  it('adds, changes and lists themes, keeping the style', () => {
    const store = memory({ icons: [], style: { sizes: [16, 24] } })
    expect(textOf(call(store, 'get_theme', {}))).toMatch(/unsaved starter/)
    const added = textOf(call(store, 'set_theme', { name: 'Brand', light: { accent: '#7c3aed' }, radius: 10 }))
    const id = added.match(/\((.+?)\)/)![1]
    expect(store.lib.style?.sizes).toEqual([16, 24])
    expect(store.lib.style?.themes?.[0]).toMatchObject({ id, name: 'Brand', radius: 10, sizes: { sm: 16, lg: 24 } })
    call(store, 'set_theme', { id, dark: { accent: 'hsl(260 90% 70%)' } })
    expect(store.lib.style?.themes?.[0]).toMatchObject({ light: { accent: '#7c3aed' }, dark: { accent: 'hsl(260 90% 70%)' } })
    expect(JSON.parse(textOf(call(store, 'get_theme', { id: 'brand' }))).id).toBe(id)
    const bad = call(store, 'set_theme', { id, light: { accent: 'nope;' }, sizes: { xs: 40 } })
    expect(bad.isError).toBe(true)
    expect(textOf(bad)).toMatch(/light.accent.*xs/s)
    expect(call(store, 'set_theme', { id: 'missing' }).isError).toBe(true)
  })

  it('sets sizes and strokes, updating icons only when asked', () => {
    const store = memory({ icons: [], style: { sizes: [16, 24], themes: [] } })
    call(store, 'create_icon', { name: 'Bell' })
    const r = call(store, 'set_style', { sizes: [16, 20, 24], strokes: { 16: 1.5, 20: 1.75, 24: 2 } })
    expect(r.isError).toBeFalsy()
    expect(store.lib.style).toMatchObject({ sizes: [16, 20, 24], strokes: { 16: 1.5, 20: 1.75, 24: 2 }, themes: [] })
    expect(Object.keys(store.lib.icons[0].variants)).toEqual(['16', '24'])
    call(store, 'set_style', { sizes: [16, 20, 24], strokes: { 16: 1.5, 20: 1.75, 24: 2 }, update_icons: true })
    expect(store.lib.icons[0].variants[20].strokeWidth).toBe(1.75)
    expect(call(store, 'set_style', { sizes: [16, 7] }).isError).toBe(true)
    expect(call(store, 'set_style', { sizes: [16], strokes: { 16: 9 } }).isError).toBe(true)
  })

  it('refuses repeats and makes variations on purpose', () => {
    const store = memory({ icons: [], style: { sizes: [24] } })
    const box = [{ op: 'add', shape: { kind: 'rect', x: 4, y: 4, w: 16, h: 16, r: 1 } }]
    call(store, 'create_icon', { name: 'Gear', size: 24, ops: box })
    const gear = store.lib.icons[0].id
    const near = call(store, 'create_icon', { name: 'Settings', size: 24, ops: [{ op: 'add', shape: { kind: 'ellipse', x: 6, y: 6, w: 12, h: 12 } }] })
    expect(near.isError).toBe(true)
    expect(textOf(near)).toContain('Gear is already here')
    const twin = call(store, 'create_icon', { name: 'Box', size: 24, ops: box })
    expect(textOf(twin)).toContain('Looks almost the same as Gear')
    expect(call(store, 'create_icon', { name: 'Box', size: 24, ops: box, make_anyway: true }).isError).toBeFalsy()
    const off = call(store, 'create_icon', { name: 'Gear off', size: 24, ops: [{ op: 'add', shape: { kind: 'ellipse', x: 5, y: 5, w: 14, h: 14 } }], variant_of: 'Gear' })
    expect(textOf(off)).toContain('a variation of Gear')
    expect(store.lib.icons.find((i) => i.name === 'Gear off')?.variantOf).toBe(gear)
    expect(textOf(call(store, 'list_icons', {}))).toContain(`variation of ${gear}`)
    expect(textOf(call(store, 'check_names', { names: ['Cog', 'Rocket'] }))).toMatch(/1 of 2 already here[\s\S]*Cog: already here as Gear/)
  })

  it('sets the look and brings icons in line when asked', () => {
    const store = memory({ icons: [], style: { sizes: [24] } })
    call(store, 'create_icon', { name: 'Card', size: 24, ops: [{ op: 'add', shape: { kind: 'rect', x: 4, y: 4, w: 16, h: 16, r: 1 } }] })
    const r = call(store, 'set_look', { corner: 3, ends: 'square', detail: 'low', update_icons: true })
    expect(r.isError).toBeFalsy()
    expect(store.lib.style).toMatchObject({ corner: 3, ends: 'square', detail: 'low' })
    expect(store.lib.icons[0].variants[24].shapes![0].contours[0].nodes[0].r).toBe(3)
    expect(textOf(call(store, 'export_svgs', {}))).toContain('stroke-linecap="square"')
    call(store, 'set_look', { ends: null })
    expect(store.lib.style!.ends).toBeUndefined()
    expect(call(store, 'set_look', { paint: 'stripy' }).isError).toBe(true)
    expect(call(store, 'set_look', {}).isError).toBe(true)
  })

  it('makes a theme from code files and reports what it found', () => {
    const store = memory({ icons: [], name: 'My icons' })
    const tpl = JSON.parse(textOf(call(store, 'theme_template', {})).split('\nColours')[0])
    expect(tpl.format).toBe('icon-legend-theme/1')
    tpl.name = 'Acme'
    tpl.light.accent = '#e11d48'
    tpl.radius = 10
    const out = textOf(call(store, 'import_theme', { files: [{ name: 'theme.json', text: JSON.stringify(tpl) }, { name: 'globals.css', text: '.dark { --background: #0b0b0c; }' }] }))
    expect(out).toMatch(/^Added Acme \(/)
    expect(out).toContain('Read theme.json: theme file; globals.css: CSS.')
    expect(out).toContain('Not found, kept')
    const saved = store.lib.style!.themes![0]
    expect(saved).toMatchObject({ name: 'Acme', radius: 10 })
    expect(saved.light.accent).toBe('#e11d48')
    expect(saved.dark.background).toBe('#0b0b0c')
    const again = textOf(call(store, 'import_theme', { id: saved.id, files: [{ text: ':root { --primary: #0ea5e9; }' }] }))
    expect(again).toMatch(/^Updated Acme/)
    expect(store.lib.style!.themes).toHaveLength(1)
    expect(store.lib.style!.themes![0]).toMatchObject({ radius: 10, light: { accent: '#0ea5e9' } })
    const bad = call(store, 'import_theme', { files: [{ name: 'theme.json', text: JSON.stringify({ ...tpl, light: { accent: 'var(--x)' } }) }] })
    expect(bad.isError).toBe(true)
    expect(textOf(bad)).toContain('light.accent is "var(--x)"')
    expect(call(store, 'import_theme', { files: [] }).isError).toBe(true)
  })

  it('keeps a locked style and reports style fit', () => {
    const store = memory({ icons: [], style: { sizes: [24], strokes: { 24: 1.5 }, locked: true } })
    call(store, 'create_icon', { name: 'Card', size: 24, ops: [{ op: 'add', shape: { kind: 'rect', x: 4, y: 4, w: 16, h: 16 } }] })
    expect(textOf(call(store, 'set_style', { sizes: [24] }))).toMatch(/locked/)
    expect(call(store, 'set_look', { corner: 2 }).isError).toBe(true)
    expect(store.lib.style!.corner).toBeUndefined()
    expect(textOf(call(store, 'check_icon', { id: 'Card' }))).toMatch(/Style fit/)
    expect(textOf(call(store, 'list_icons', {}))).toMatch(/locked/)
  })

  it('tells an agent which size goes where, and saves changes unless locked', () => {
    const store = memory({ icons: [], name: 'App', style: { sizes: [16, 24] } })
    expect(textOf(call(store, 'get_usage', { place: 'button' }))).toMatch(/^Buttons: md, 20 px/)
    expect(textOf(call(store, 'get_usage', {}))).toContain('| Tab bars and navigation | lg (large) | 24 px |')
    expect(call(store, 'get_usage', { place: 'sidebar' }).isError).toBe(true)
    expect(textOf(call(store, 'set_usage', { places: { button: 'lg' }, gap: 6 }))).toContain('| Buttons | lg (large) | 24 px |')
    expect(store.lib.style!.usage).toEqual({ places: { button: 'lg' }, gap: 6 })
    expect(call(store, 'set_usage', { target: 2 }).isError).toBe(true)
    call(store, 'set_usage', { places: { button: null }, gap: null })
    expect(store.lib.style!.usage).toBeUndefined()
    const locked = memory({ icons: [], style: { locked: true } })
    expect(call(locked, 'set_usage', { gap: 4 }).isError).toBe(true)
    expect(INSTRUCTIONS).toMatch(/get_usage/)
  })

  it('renders an icon in a theme as a colour PNG', () => {
    const store = memory({ icons: [], style: { sizes: [16, 24] } })
    call(store, 'create_icon', { name: 'Dot', size: 24, ops: [{ op: 'add', shape: { kind: 'ellipse', x: 6, y: 6, w: 12, h: 12 } }] })
    call(store, 'set_theme', { name: 'Odd', light: { accent: 'oklch(0.6 0.2 250)' } })
    const r = call(store, 'render_theme', { id: 'Dot', theme: 'Odd' })
    expect(r.isError).toBeFalsy()
    const png = Uint8Array.from(atob(r.content[0].data!), (c) => c.charCodeAt(0))
    expect([...png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG')
    expect(png[25]).toBe(2) // colour type: RGB
    expect(textOf(r)).toMatch(/oklch.*grey/)
    expect(call(store, 'render_theme', { id: 'Dot', theme: 'nope' }).isError).toBe(true)
  })
})

describe('several libraries', () => {
  const two = () => memory({ name: 'My icons', icons: [] }, [{ id: 'brand', name: 'Brand', icons: [], style: { sizes: [16, 24] } }])

  it('lists them and works on the one named', () => {
    const store = two()
    expect(textOf(call(store, 'list_libraries', {}))).toMatch(/default\tMy icons \(default\)[\s\S]*brand\tBrand/)
    expect(call(store, 'create_icon', { name: 'Bell', library: 'Brand' }).isError).toBeFalsy()
    expect(store.libs[1].icons.map((i) => i.name)).toEqual(['Bell'])
    expect(store.lib.icons).toEqual([])
  })

  it('uses the default when none is named, and asks when there is none', () => {
    const store = two()
    call(store, 'create_icon', { name: 'Home' })
    expect(store.lib.icons[0].name).toBe('Home')
    const noDefault = { ...two(), defaultId: undefined }
    const r = call(noDefault, 'list_icons', {})
    expect(r.isError).toBe(true)
    expect(textOf(r)).toContain('Say which with library')
  })

  it('says when a name fits more than one library', () => {
    const store = memory({ name: 'Brand', icons: [] }, [{ id: 'b2', name: 'brand', icons: [] }])
    expect(textOf(call(store, 'get_theme', { library: 'Brand' }))).toContain('Use an id instead')
  })

  it('creates a library with another one’s style, and copies a theme across', () => {
    const store = two()
    const added = textOf(call(store, 'set_theme', { library: 'brand', name: 'Night', radius: 6 }))
    const themeId = added.match(/\((theme-[^)]+|[a-z0-9]+)\)/)![1]
    expect(textOf(call(store, 'create_library', { name: 'Marketing', copy_style_from: 'brand' }))).toContain('with the style and themes of Brand')
    const made = store.libs[2]
    expect(made.style?.sizes).toEqual([16, 24])
    expect(made.style?.themes?.[0].name).toBe('Night')
    expect(made.style?.themes?.[0].id).not.toBe(themeId)
    expect(call(store, 'create_library', { name: 'marketing' }).isError).toBe(true)

    expect(textOf(call(store, 'copy_theme', { theme: 'Night', from: 'brand', to: 'default' }))).toContain('Copied Night to My icons')
    expect(store.lib.style?.themes?.map((t) => t.name)).toEqual(['Night'])
    call(store, 'copy_theme', { theme: 'Night', from: 'brand', to: 'default' })
    expect(store.lib.style?.themes?.[1].name).toBe('Night (from Brand)')
  })
})

describe('library stores', () => {
  const disk = () => {
    const files: Record<string, string> = {}
    const io: Io = {
      exists: (p) => p in files,
      read: (p) => files[p],
      write: (p, t) => void (files[p] = t),
      list: (d) => Object.keys(files).filter((p) => p.startsWith(`${d}/`)).map((p) => p.slice(d.length + 1)),
    }
    return { files, io }
  }

  it('keeps one library as a plain library file and grows into a bundle', () => {
    const { files, io } = disk()
    const store = fileStore('icons.json', io)
    expect(store.load().map((l) => l.id)).toEqual(['default'])
    store.save({ id: 'default', name: 'My icons', icons: [{ ...newIcon('Bell'), id: 'bell' }] })
    expect(JSON.parse(files['icons.json']).library.name).toBe('My icons')
    store.save({ id: 'brand', name: 'Brand', icons: [] })
    const back = parseLibrariesFile(files['icons.json'])
    expect(back.map((l) => l.id)).toEqual(['default', 'brand'])
    expect(back[1].icons).toHaveLength(1) // an empty library keeps a blank starter icon
  })

  it('reads a folder of library files and adds new ones by name', () => {
    const { files, io } = disk()
    files['libs/brand.json'] = libraryToFile({ name: 'Brand', icons: [{ ...newIcon('Bell'), id: 'bell' }] })
    files['libs/notes.json'] = 'not json'
    const store = folderStore('libs', io)
    expect(store.load().map((l) => [l.id, l.name])).toEqual([['brand', 'Brand']])
    expect(store.defaultId).toBe('brand')
    store.save({ id: 'x1', name: 'Brand', icons: [] })
    expect(Object.keys(files).sort()).toEqual(['libs/brand-2.json', 'libs/brand.json', 'libs/notes.json'])
    expect(pickLibrary(store, 'x1').name).toBe('Brand')
  })
})
