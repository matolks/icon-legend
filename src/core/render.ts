import { shapeD, strokeD } from './geometry'
import { shapesFor, type Icon, type Shape } from './model'

/**
 * A small software rasteriser for icons, with no canvas and no dependencies, so the agent
 * server and the MCP server can look at what they drew (a PNG for the model, a text grid for
 * logs and tests). It understands the paths the app itself writes: M, L, C and Z, absolute.
 */

type P = { x: number; y: number }
type Poly = { pts: P[]; closed: boolean }

/** Flatten a path the app wrote into polylines, splitting curves into short straight steps. */
export function flattenD(d: string, tol = 0.05): Poly[] {
  const out: Poly[] = []
  const tok = d.match(/[MLCZ]|-?\d*\.?\d+(?:e-?\d+)?/gi) ?? []
  let i = 0
  let cur: Poly | null = null
  let at: P = { x: 0, y: 0 }
  const num = () => parseFloat(tok[i++])
  while (i < tok.length) {
    const cmd = tok[i++].toUpperCase()
    if (cmd === 'M') {
      at = { x: num(), y: num() }
      cur = { pts: [at], closed: false }
      out.push(cur)
    } else if (cmd === 'L' && cur) {
      at = { x: num(), y: num() }
      cur.pts.push(at)
    } else if (cmd === 'C' && cur) {
      const a = at
      const b = { x: num(), y: num() }
      const c = { x: num(), y: num() }
      const e = { x: num(), y: num() }
      const len = Math.hypot(b.x - a.x, b.y - a.y) + Math.hypot(c.x - b.x, c.y - b.y) + Math.hypot(e.x - c.x, e.y - c.y)
      const n = Math.max(2, Math.min(64, Math.ceil(Math.sqrt(len / tol))))
      for (let k = 1; k <= n; k++) {
        const t = k / n
        const u = 1 - t
        cur.pts.push({
          x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * e.x,
          y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * e.y,
        })
      }
      at = e
    } else if (cmd === 'Z' && cur) {
      cur.closed = true
      at = cur.pts[0]
    }
  }
  return out
}

function insideEvenOdd(polys: Poly[], x: number, y: number): boolean {
  let inside = false
  for (const { pts } of polys) {
    for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
      const p = pts[a]
      const q = pts[b]
      if (p.y > y !== q.y > y && x < ((q.x - p.x) * (y - p.y)) / (q.y - p.y) + p.x) inside = !inside
    }
  }
  return inside
}

function nearLine(polys: Poly[], x: number, y: number, half: number): boolean {
  const h2 = half * half
  for (const { pts, closed } of polys) {
    const n = closed ? pts.length : pts.length - 1
    for (let k = 0; k < n; k++) {
      const p = pts[k]
      const q = pts[(k + 1) % pts.length]
      const dx = q.x - p.x
      const dy = q.y - p.y
      const l2 = dx * dx + dy * dy
      const t = l2 ? Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / l2)) : 0
      const ex = p.x + t * dx - x
      const ey = p.y + t * dy - y
      if (ex * ex + ey * ey <= h2) return true
    }
  }
  return false
}

type Layer = { fill: Poly[] | null; stroke: Poly[] | null }

function layersOf(shapes: Shape[]): Layer[] {
  return shapes.map((s) => ({
    fill: s.fill ? flattenD(shapeD(s)) : null,
    stroke: s.stroke ? flattenD(strokeD(s)) : null,
  }))
}

/**
 * Ink coverage, 0 to 255 per pixel, of shapes on a `size` canvas drawn `scale` times larger.
 * Strokes are `strokeWidth` wide with round ends and joins, like the export.
 */
export function rasterize(shapes: Shape[], size: number, strokeWidth: number, scale = 8, samples = 3): { w: number; h: number; ink: Uint8Array } {
  const w = Math.round(size * scale)
  const layers = layersOf(shapes)
  const ink = new Uint8Array(w * w)
  const half = strokeWidth / 2
  const n = samples * samples
  for (let py = 0; py < w; py++)
    for (let px = 0; px < w; px++) {
      let hit = 0
      for (let sy = 0; sy < samples; sy++)
        for (let sx = 0; sx < samples; sx++) {
          const x = (px + (sx + 0.5) / samples) / scale
          const y = (py + (sy + 0.5) / samples) / scale
          if (layers.some((l) => (l.fill && insideEvenOdd(l.fill, x, y)) || (l.stroke && nearLine(l.stroke, x, y, half)))) hit++
        }
      ink[py * w + px] = Math.round((hit / n) * 255)
    }
  return { w, h: w, ink }
}

/** One size of an icon, rasterised. */
export const rasterizeIcon = (icon: Icon, size: number, scale = 8) => rasterize(shapesFor(icon, size), size, icon.variants[size].strokeWidth, scale)

/**
 * The icon at its real size as text, one character per pixel: '#' mostly ink, '+' partly,
 * '.' empty. Lets a model or a test see blur and off-grid edges without an image.
 */
export function textGrid(shapes: Shape[], size: number, strokeWidth: number): string {
  const { w, ink } = rasterize(shapes, size, strokeWidth, 1, 4)
  const rows: string[] = []
  for (let y = 0; y < w; y++) {
    let row = ''
    for (let x = 0; x < w; x++) {
      const v = ink[y * w + x]
      row += v > 190 ? '#' : v > 40 ? '+' : '.'
    }
    rows.push(row)
  }
  return rows.join('\n')
}

/* ---------- PNG: grey ink on white, with an optional faint pixel grid ---------- */

const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const b of bytes) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, data.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  out.set(data, 8)
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

function pngOf(w: number, h: number, colorType: 0 | 2, raw: Uint8Array, deflate: (b: Uint8Array) => Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13)
  const dv = new DataView(ihdr.buffer)
  dv.setUint32(0, w)
  dv.setUint32(4, h)
  ihdr.set([8, colorType, 0, 0, 0], 8)
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', deflate(raw)), chunk('IEND', new Uint8Array())]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

/** Encode `w`×`h` RGB pixels (three bytes each, row by row) as a colour PNG. */
export function toRgbPng(w: number, h: number, rgb: Uint8Array, deflate: (b: Uint8Array) => Uint8Array): Uint8Array {
  const raw = new Uint8Array((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1)
  return pngOf(w, h, 2, raw, deflate)
}

/**
 * Encode a coverage map as an 8-bit greyscale PNG. `deflate` is passed in (Node's
 * zlib.deflateSync) so this file stays free of Node imports. `grid` draws the icon's pixel
 * grid every `grid` image pixels, which helps a model judge alignment.
 */
export function toPng(r: { w: number; h: number; ink: Uint8Array }, deflate: (b: Uint8Array) => Uint8Array, grid = 0): Uint8Array {
  const raw = new Uint8Array((r.w + 1) * r.h)
  for (let y = 0; y < r.h; y++) {
    raw[y * (r.w + 1)] = 0
    for (let x = 0; x < r.w; x++) {
      const onGrid = grid > 0 && (x % grid === 0 || y % grid === 0)
      const paper = onGrid ? 228 : 255
      raw[y * (r.w + 1) + 1 + x] = Math.round(paper - (r.ink[y * r.w + x] / 255) * (paper - 20))
    }
  }
  return pngOf(r.w, r.h, 0, raw, deflate)
}
