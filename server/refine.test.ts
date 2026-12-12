import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { detectPaint, overlap, paintOfSet } from '../src/core/paint'
import { svgToShapes } from '../src/core/svgImport'
import { draw } from './agent'
import { scriptedModel, type Ask, type Block } from './claude'
import { refineVersions } from './regen'
import { samplesIn } from '../src/core/stylePresets'
import { route } from './routes'

// Vince's filled icon, as the app exports it: solid paths, no strokes.
const SVG = readFileSync('src/core/fixtures/challenge-24.svg', 'utf8')
const icon = svgToShapes(SVG, 24)
const deflate = (b: Uint8Array) => deflateSync(b)
const textOf = (a: Ask) => (a.messages[0].content as Block[]).flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n')

// A reply that throws the drawing away and draws a stroked circle instead: what used to come back.
const REDRAWN = JSON.stringify({ note: 'redrew', ops: [{ op: 'delete', ids: icon.map((s) => s.id) }, { op: 'add', shape: { kind: 'circle', cx: 12, cy: 12, r: 8, fill: false, stroke: true } }] })
const TIDIED = JSON.stringify({ note: 'snapped', ops: [{ op: 'grid' }] })

describe('filled icons', () => {
  it('reads the fixture as filled', () => {
    expect(icon.length).toBe(2)
    expect(icon.every((s) => s.fill && !s.stroke)).toBe(true)
    expect(detectPaint(icon)).toBe('filled')
    expect(paintOfSet([icon, icon, []], 'outline')).toBe('filled')
  })

  it('measures how much of a silhouette survives', () => {
    expect(overlap(icon, icon, 24, 2)).toBe(1)
    const moved = icon.map((s) => ({ ...s, contours: s.contours.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...n, x: n.x + 6 })) })) }))
    expect(overlap(icon, moved, 24, 2)).toBeLessThan(0.4)
  })

  it('shows the model the drawing, its SVG, a picture and the filled rules', async () => {
    const m = scriptedModel([TIDIED])
    await draw({ shapes: icon, size: 24, strokeWidth: 2.47, ask: 'tidy', paint: 'filled', rounds: 1 }, m, deflate)
    const blocks = m.asks[0].messages[0].content as Block[]
    expect(blocks.some((b) => b.type === 'image')).toBe(true)
    const text = textOf(m.asks[0])
    expect(text).toContain('"fill":true')
    expect(text).toContain('<svg')
    expect(text).toContain('FILLED')
    expect(text).toContain('1.5 px')
  })

  it('gives a model without pictures the ink as text', async () => {
    const m = scriptedModel([TIDIED])
    m.images = false
    await draw({ shapes: icon, size: 24, strokeWidth: 2.47, ask: 'tidy', rounds: 1 }, m, deflate)
    expect(textOf(m.asks[0])).toMatch(/one character per pixel[^]*#/)
  })

  it('refine edits the drawing in place and keeps what holds its shape', async () => {
    const m = scriptedModel([TIDIED, TIDIED, TIDIED])
    const r = await refineVersions({ name: 'Challenge', shapes: icon, size: 24, strokeWidth: 2.47, level: 'tidy', paint: 'filled' }, m, deflate)
    expect(r.versions).toHaveLength(3)
    expect(r.strayed).toBe(0)
    // It started from the real drawing, not an empty canvas.
    expect(textOf(m.asks[0])).toContain('Shapes, bottom to top')
    for (const v of r.versions) expect(v.overlap).toBeGreaterThan(0.85)
  })

  it('sends a version that lost the shape back, then leaves it out', async () => {
    // Every round redraws it as a circle, so every version strays.
    const m = scriptedModel(Array(9).fill(REDRAWN))
    const r = await refineVersions({ name: 'Challenge', shapes: icon, size: 24, strokeWidth: 2.47, level: 'clean', paint: 'filled' }, m, deflate)
    expect(r.versions).toHaveLength(0)
    expect(r.strayed).toBe(3)
    expect(r.failed[0]).toMatch(/lost the original's shape/)
    // The fix round told it why.
    expect(JSON.stringify(m.asks.map((a) => a.messages))).toMatch(/silhouette strayed/)
  })

  it('sends a filled blob back when the drawing it came from had detail', async () => {
    const calendar = samplesIn({ stroke: 2, corner: 2, paint: 'outline' })[2].variants[24].shapes!
    // Fills the outline in: one solid disc where the calendar had a header line.
    const blob = JSON.stringify({ note: 'filled', ops: [{ op: 'delete', ids: calendar.map((s) => s.id) }, { op: 'add', shape: { kind: 'circle', cx: 12, cy: 12, r: 9, fill: true, stroke: false } }] })
    const m = scriptedModel([blob, JSON.stringify({ ops: [] })])
    const d = await draw({ shapes: calendar, size: 24, strokeWidth: 2, ask: 'make it filled', paint: 'filled', rounds: 2 }, m, deflate)
    expect(m.asks).toHaveLength(2)
    expect(JSON.stringify(m.asks[1].messages)).toMatch(/filled blob/)
    expect(d.findings.some((f) => f.level === 'error' && /filled blob/.test(f.message))).toBe(true)
    // His own filled icon has its detail, so tidying it raises nothing.
    const ok = await draw({ shapes: icon, size: 24, strokeWidth: 2.47, ask: 'tidy', paint: 'filled', rounds: 1 }, scriptedModel([TIDIED]), deflate)
    expect(ok.findings.some((f) => /blob/.test(f.message))).toBe(false)
  })

  it('redraw may change the shape', async () => {
    const m = scriptedModel([JSON.stringify({ ops: [{ op: 'add', shape: { kind: 'circle', cx: 12, cy: 12, r: 8, fill: true, stroke: false } }] }), JSON.stringify({ ops: [] })])
    const r = await refineVersions({ name: 'Challenge', shapes: icon, size: 24, strokeWidth: 2.47, level: 'redraw', paint: 'filled', count: 1 }, m, deflate)
    expect(r.versions).toHaveLength(1)
    // A plain disc lost his figure's cut-outs, so it was sent back once and comes flagged.
    expect(r.versions[0].findings.some((f) => /filled blob/.test(f.message))).toBe(true)
    // Redraw gets the drawing with its paint, and the filled rules.
    expect(textOf(m.asks[0])).toMatch(/"fill":true[^]*FILLED|FILLED[^]*"fill":true/)
  })

  it('has a route', async () => {
    const m = scriptedModel([TIDIED])
    const r = await route('POST', '/api/refine', { name: 'Challenge', shapes: icon, size: 24, strokeWidth: 2.47, level: 'tidy', paint: 'filled', count: 1 }, { model: m, deflate })
    expect(r.status).toBe(200)
    expect((r.body as { versions: unknown[] }).versions).toHaveLength(1)
  })
})
