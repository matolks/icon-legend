import { readFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { detectPaint, KEEP, overlap, paintOfSet } from '../src/core/paint'
import { gridShapes } from '../src/core/geometry'
import { pieces } from '../src/core/filled'
import { svgToShapes } from '../src/core/svgImport'
import { draw } from './agent'
import { scriptedModel, type Ask, type Block } from './claude'
import { refineVersions } from './regen'
import { samplesIn } from '../src/core/stylePresets'
import { route } from './routes'

// Vince's filled icon, as the app exports it: solid paths, no strokes.
const SVG = readFileSync('src/core/fixtures/challenge-24.svg', 'utf8')
const icon = svgToShapes(SVG, 24)
// His 16 px filled icon: a sandwich of three stacked solids with thin gaps between the layers.
const lunch = svgToShapes(readFileSync('src/core/fixtures/lunch-16.svg', 'utf8'), 16)
const deflate = (b: Uint8Array) => deflateSync(b)
const textOf = (a: Ask) => (a.messages[0].content as Block[]).flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n')

// A reply that throws the drawing away and draws a stroked circle instead: what used to come back.
const REDRAWN = JSON.stringify({ note: 'redrew', ops: [{ op: 'delete', ids: icon.map((s) => s.id) }, { op: 'add', shape: { kind: 'circle', cx: 12, cy: 12, r: 8, fill: false, stroke: true } }] })
const TIDIED = JSON.stringify({ note: 'snapped', ops: [{ op: 'grid' }] })

describe('filled icons', { timeout: 20000 }, () => {
  it('reads the fixture as filled', () => {
    expect(icon.length).toBe(2)
    expect(icon.every((s) => s.fill && !s.stroke)).toBe(true)
    expect(detectPaint(icon)).toBe('filled')
    expect(paintOfSet([icon, icon, []], 'outline')).toBe('filled')
  })

  it('measures how much of a silhouette survives', () => {
    expect(overlap(icon, icon, 24, 2)).toBe(1)
    const moved = icon.map((s) => ({ ...s, contours: s.contours.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...n, x: n.x + 6 })) })) }))
    // Moved 6 px, it has strayed even for Clean up.
    expect(overlap(icon, moved, 24, 2)).toBeLessThan(KEEP.clean - 0.1)
    // Snapping his 16 px icon to the grid moves edges a quarter pixel: that hasn't strayed at all.
    expect(overlap(lunch, gridShapes(lunch, 0.75), 16, 0.75)).toBeGreaterThan(0.97)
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
    // A plain disc lost his figure's cut-outs, so it was sent back once and comes flagged, and
    // it's further from the look of his icons than his own drawing, so the gate holds it back.
    expect(r.versions).toHaveLength(0)
    expect(r.held).toHaveLength(1)
    expect(r.held![0].findings.some((f) => /filled blob/.test(f.message))).toBe(true)
    expect(r.verdicts![0].why).toMatch(/below the drawing/)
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


describe('lunch-16, a small filled icon in layers', { timeout: 20000 }, () => {
  it('tidies on its own 16 px grid and keeps the three layers apart', async () => {
    const m = scriptedModel([TIDIED, TIDIED, TIDIED])
    const r = await refineVersions({ name: 'Lunch', shapes: lunch, size: 16, strokeWidth: 0.75, level: 'tidy', paint: 'filled' }, m, deflate)
    expect(r.versions).toHaveLength(3)
    for (const v of r.versions) {
      expect(pieces(v.shapes, 16, 0.75)).toBe(3)
      expect(v.findings.some((f) => f.level === 'error')).toBe(false)
    }
    const text = textOf(m.asks[0])
    expect(text).toContain('Canvas 16x16, stroke width 0.75')
    expect(text).toMatch(/gaps between them as drawn/)
  })

  it('sends a clean-up back when its layers run together', async () => {
    // Redraws the middle layer as a plain band that covers both gaps.
    const fused = JSON.stringify({ ops: [{ op: 'delete', ids: [lunch[1].id] }, { op: 'add', shape: { kind: 'rect', x: 2, y: 6, w: 12.5, h: 6, fill: true, stroke: false, id: lunch[1].id } }] })
    const m = scriptedModel([fused, JSON.stringify({ ops: [] })])
    const d = await draw({ shapes: lunch, size: 16, strokeWidth: 0.75, ask: 'clean up', paint: 'filled', rounds: 2, keep: { shapes: lunch, min: 0.5 }, source: lunch }, m, deflate)
    expect(JSON.stringify(m.asks[1].messages)).toMatch(/stood apart/)
    expect(d.findings.some((f) => /stood apart/.test(f.message))).toBe(true)
  })
})

describe('refining several icons as a set', { timeout: 20000 }, () => {
  it('refines each one, showing it the others', async () => {
    const m = scriptedModel(Array(6).fill(TIDIED))
    const r = await route(
      'POST',
      '/api/refine-many',
      { icons: [{ id: 'c', name: 'Challenge', shapes: icon, paint: 'filled', strokeWidth: 2.47 }, { id: 'l', name: 'Lunch', shapes: lunch, paint: 'filled' }], size: 24, strokeWidth: 2, level: 'tidy', count: 3 },
      { model: m, deflate },
    )
    expect(r.status).toBe(200)
    const body = r.body as { results: { id: string; versions: unknown[] }[] }
    expect(body.results.map((x) => x.id)).toEqual(['c', 'l'])
    expect(body.results.every((x) => x.versions.length === 3)).toBe(true)
    // Each ask names the other icon as part of the set.
    const asks = m.asks.map(textOf)
    expect(asks.some((t) => t.includes('Lunch:') && t.includes('"Challenge"'))).toBe(true)
    expect(asks.every((t) => /refined together/.test(t))).toBe(true)
  })

  it('says what it needs', async () => {
    const r = await route('POST', '/api/refine-many', { icons: [], size: 24, strokeWidth: 2 }, { model: scriptedModel([]), deflate })
    expect(r.status).toBe(400)
  })
})
