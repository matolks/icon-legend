import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { describe, expect, it } from 'vitest'
import { libraryToFile } from './libraryFile'
import { faviconSvg, markIcon, markShapes } from './mark'
import { boundsOf } from './geometry'
import { svgFor } from './export'

// The generated files are checked in. Run `npm run mark` after changing the mark.
const FILES: Record<string, () => string> = {
  'public/favicon.svg': faviconSvg,
  'docs/mark/icon-legend-mark-16.svg': () => svgFor(markIcon(), 16),
  'docs/mark/icon-legend-mark-24.svg': () => svgFor(markIcon(), 24),
  'docs/mark/icon-legend-mark.library.json': () => libraryToFile({ icons: [markIcon()] }).replace(/"savedAt": "[^"]*"/, '"savedAt": "2026-12-11T00:00:00.000Z"'),
}

describe('the mark', () => {
  it('is one filled shape with three cells cut out', () => {
    for (const size of [16, 24] as const) {
      const [s] = markShapes(size)
      expect(s.fill).toBe(true)
      expect(s.contours).toHaveLength(4)
      const b = boundsOf([s])!
      expect(b.x).toBeGreaterThanOrEqual(1)
      expect(b.x + b.w).toBeLessThanOrEqual(size - 1)
    }
  })

  it('gives the favicon a real colour that changes for dark tab bars', () => {
    const svg = faviconSvg()
    expect(svg).not.toContain('currentColor')
    expect(svg).toContain('prefers-color-scheme:dark')
  })

  it('matches the checked-in files', () => {
    for (const [path, make] of Object.entries(FILES)) {
      if (process.env.WRITE_MARK) writeFileSync(path, make())
      expect(existsSync(path), `${path} is missing: run npm run mark`).toBe(true)
      expect(readFileSync(path, 'utf8'), `${path} is out of date: run npm run mark`).toBe(make())
    }
  })
})
