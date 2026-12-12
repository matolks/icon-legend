import { describe, expect, it } from 'vitest'
import { makeRect } from './core/geometry'
import { newIcon, withShapes } from './core/model'
import { clearClip, clipSvg, readClip, writeClip, type Clip } from './clipboard'

const store = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}
const box = withShapes(newIcon('Box', { sizes: [24] }), 24, [{ ...makeRect({ x: 4, y: 4, w: 16, h: 16 }, 2), fill: false, stroke: true }])

describe('clipboard', () => {
  it('outlives the library that copied it, and a reload', () => {
    const s = store()
    const clip: Clip = { kind: 'icons', icons: [box], from: { id: 'a', name: 'Shop' } }
    writeClip(clip, s)
    expect(readClip(s)).toBe(clip)
    clearClip()
    expect(readClip(s)).toEqual(clip)
  })

  it('is SVG for other apps', () => {
    const icons: Clip = { kind: 'icons', icons: [box, { ...box, id: 'b' }], from: { id: 'a', name: 'Shop' } }
    expect(clipSvg(icons).match(/<svg/g)).toHaveLength(2)
    const shapes: Clip = { kind: 'shapes', shapes: box.variants[24].shapes!, size: 24, strokeWidth: 2, iconId: box.id, libraryId: 'a', pastes: 0 }
    expect(clipSvg(shapes)).toMatch(/^<svg[^>]*viewBox="0 0 24 24"/)
    clearClip()
  })
})
