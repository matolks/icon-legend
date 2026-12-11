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
