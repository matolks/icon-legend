import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import type { Library } from '../../src/core/model'
import { handleLine } from './protocol'
import { makeTools, type Store } from './tools'

const tools = makeTools(deflateSync)
function memory(start: Library = { icons: [] }): Store & { lib: Library; writes: number } {
  const s = { lib: start, writes: 0, read: () => structuredClone(s.lib), write: (l: Library) => ((s.lib = l), s.writes++) }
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
    expect(list.prompts.map((p) => p.name)).toEqual(['setup_theme'])
    const got = rpc(store, 'prompts/get', { name: 'setup_theme' }).result as { messages: { content: { text: string } }[] }
    const body = got.messages[0].content.text
    expect(body).toMatch(/^# Set up Icon Legend/)
    expect(body).toMatch(/set_theme/)
    expect(rpc(store, 'prompts/get', { name: 'x' }).error?.code).toBe(-32602)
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
