import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { svgToShapes } from '../src/core/svgImport'
import { draw } from './agent'
import { scriptedModel, type Ask, type Block } from './claude'
import { examplesText } from './examples'
import { parseParts } from './parts'
import { refineVersions } from './regen'
import { route } from './routes'

const deflate = (b: Uint8Array) => deflateSync(b)
const lunch = svgToShapes(readFileSync('src/core/fixtures/lunch-16.svg', 'utf8'), 16)
const textOf = (a: Ask) =>
  a.messages
    .flatMap((m) => (typeof m.content === 'string' ? [m.content] : (m.content as Block[]).flatMap((b) => (b.type === 'text' ? [b.text] : []))))
    .join('\n')
// The model's turn is added to the same list after it answers, so look at the last thing sent to it.
const lastSent = (a: Ask) => [...a.messages].reverse().find((m) => m.role === 'user' && typeof m.content !== 'string')!.content as Block[]
const lastText = (a: Ask) => lastSent(a).flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n')
const images = (a: Ask) => lastSent(a).filter((b) => b.type === 'image').length

const NOTHING = JSON.stringify({ note: 'kept as is', ops: [] })
const NUDGE = JSON.stringify({ note: 'bottom layer sat high', ops: [{ op: 'move', ids: ['svg-1'], dx: 0, dy: 0.25 }] })
const WRECK = JSON.stringify({ note: 'made it bigger', ops: [{ op: 'scale', ids: ['svg-1', 'svg-2', 'svg-3'], by: 0.4 }] })

describe('look and fix', { timeout: 20000 }, () => {
  it('shows the draft beside the original and applies the named fix', async () => {
    const m = scriptedModel([NOTHING, NUDGE])
    const d = await draw({ shapes: lunch, size: 16, strokeWidth: 0.75, ask: 'clean up', rounds: 1, review: 1, keep: { shapes: lunch, min: 0.7 } }, m, deflate)
    expect(m.asks).toHaveLength(2)
    expect(images(m.asks[1])).toBe(1)
    expect(lastText(m.asks[1])).toContain('Left: the drawing you started from')
    expect(d.note).toContain('Then: bottom layer sat high')
    expect(d.shapes).not.toEqual(lunch)
  })

  it('drops a fix that loses the shape', async () => {
    const m = scriptedModel([NOTHING, WRECK])
    const d = await draw({ shapes: lunch, size: 16, strokeWidth: 0.75, ask: 'clean up', rounds: 1, review: 1, keep: { shapes: lunch, min: 0.8 } }, m, deflate)
    expect(m.asks).toHaveLength(2)
    expect(d.shapes).toEqual(lunch)
    expect(d.note).not.toContain('Then:')
  })

  it('keeps the draft when the look fails', async () => {
    const m = scriptedModel([NOTHING])
    const d = await draw({ shapes: lunch, size: 16, strokeWidth: 0.75, ask: 'clean up', rounds: 1, review: 1 }, m, deflate)
    expect(d.shapes).toEqual(lunch)
  })

  it('skips the look for a model that takes no pictures', async () => {
    const m = scriptedModel([NOTHING, NUDGE])
    m.images = false
    await draw({ shapes: lunch, size: 16, strokeWidth: 0.75, ask: 'clean up', rounds: 1, review: 1 }, m, deflate)
    expect(m.asks).toHaveLength(1)
  })
})

describe('parts', { timeout: 20000 }, () => {
  it('reads part names for known shapes only', () => {
    expect(parseParts('ok {"labels":{"a":"Top  Bun","b":"lettuce","zz":"ghost","c":3}}', ['a', 'b', 'c'])).toEqual({ a: 'top bun', b: 'lettuce' })
    expect(() => parseParts('{"labels":{"zz":"x"}}', ['a'])).toThrow()
  })

  it('names parts over the route, with the picture', async () => {
    const m = scriptedModel([JSON.stringify({ labels: { 'svg-1': 'bottom', 'svg-2': 'top', 'svg-3': 'filling' } })])
    const r = await route('POST', '/api/parts', { name: 'lunch', shapes: lunch, size: 16, strokeWidth: 0.75 }, { model: m, deflate })
    expect(r.status).toBe(200)
    expect((r.body as { labels: Record<string, string> }).labels['svg-3']).toBe('filling')
    expect(images(m.asks[0])).toBe(1)
    expect((await route('POST', '/api/parts', { shapes: [] }, { model: m, deflate })).status).toBe(400)
  })

  it('refines one part at a time and leaves the others alone', async () => {
    const labelled = lunch.map((s) => (s.id === 'svg-2' ? { ...s, label: 'top bun' } : s))
    const asks: string[] = []
    const reply = (a: Ask) => {
      asks.push(textOf(a))
      return JSON.stringify({ note: 'smoother', ops: [{ op: 'move', ids: ['svg-2'], dx: 0, dy: 0.1 }] })
    }
    const m = scriptedModel([reply, NOTHING])
    const r = await refineVersions({ name: 'lunch', shapes: labelled, size: 16, strokeWidth: 0.75, level: 'clean', count: 1, parts: ['svg-2', 'nope'] }, m, deflate)
    expect(r.versions).toHaveLength(1)
    expect(asks[0]).toContain('Work on one part only: the top bun (shape svg-2)')
    expect(asks[0]).toContain('Selected (only these may change): ["svg-2"]')
    const v = r.versions[0].shapes
    // Only the picked part changed.
    expect(v.find((s) => s.id === 'svg-1')).toEqual(labelled.find((s) => s.id === 'svg-1'))
    expect(v.find((s) => s.id === 'svg-3')).toEqual(labelled.find((s) => s.id === 'svg-3'))
    expect(v.find((s) => s.id === 'svg-2')).not.toEqual(labelled.find((s) => s.id === 'svg-2'))
    expect(r.versions[0].note).toContain('Top bun: smoother')
  })
})

describe('his icons as the detail standard', () => {
  it('puts challenge and lunch in every make and refine prompt', async () => {
    const m = scriptedModel([NOTHING])
    await refineVersions({ name: 'lunch', shapes: lunch, size: 16, strokeWidth: 0.75, level: 'tidy', count: 1, paint: 'filled' }, m, deflate)
    const text = textOf(m.asks[0])
    expect(text).toContain('challenge (24 px)')
    expect(text).toContain('lunch (16 px)')
    expect(examplesText('outline')).toContain('not the fill')
  })
})
