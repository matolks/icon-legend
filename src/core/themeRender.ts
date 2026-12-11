import { shapesFor, sizesOf, type Icon } from './model'
import { rasterize, toRgbPng } from './render'
import { nearestMaster, SIZE_ROLES, type Mode, type Theme } from './theme'

/*
 * A picture of an icon in a theme, for an agent to check its work: each mode as a band with
 * the icon at every role size in the text colour, then on a card, on an accent button and in
 * the danger colour. Drawn with the same rasteriser as view_icon, so no browser is needed.
 */

type RGBA = [number, number, number, number]

const NAMED: Record<string, RGBA> = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] }

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const k = (n: number) => (n + h / 30) % 12
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))
  return [f(0) * 255, f(8) * 255, f(4) * 255]
}

/** Hex, rgb() and hsl() as RGBA, or null for anything else (oklch, most names). */
export function parseColor(input: string): RGBA | null {
  const v = input.trim().toLowerCase()
  if (NAMED[v]) return NAMED[v]
  const hex = v.match(/^#([0-9a-f]{3,8})$/)
  if (hex) {
    let h = hex[1]
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join('')
    if (h.length !== 6 && h.length !== 8) return null
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16)
    return [n(0), n(2), n(4), h.length === 8 ? n(6) / 255 : 1]
  }
  const fn = v.match(/^(rgba?|hsla?)\((.*)\)$/)
  if (!fn) return null
  const parts = fn[2].split(/[\s,/]+/).filter(Boolean)
  if (parts.length < 3) return null
  const alpha = parts[3] === undefined ? 1 : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3])
  if (fn[1].startsWith('rgb')) {
    const c = parts.slice(0, 3).map((p) => (p.endsWith('%') ? (parseFloat(p) * 255) / 100 : parseFloat(p)))
    if (c.some(Number.isNaN)) return null
    return [c[0], c[1], c[2], alpha]
  }
  const [h, s, l] = [parseFloat(parts[0]), parseFloat(parts[1]) / 100, parseFloat(parts[2]) / 100]
  if ([h, s, l].some(Number.isNaN)) return null
  return [...hslToRgb(((h % 360) + 360) % 360, s, l), alpha]
}

const Z = 4

class Canvas {
  rgb: Uint8Array
  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.rgb = new Uint8Array(w * h * 3)
  }
  blend(x: number, y: number, c: RGBA, cover: number) {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return
    const a = c[3] * cover
    if (a <= 0) return
    const i = (y * this.w + x) * 3
    for (let k = 0; k < 3; k++) this.rgb[i + k] = Math.round(this.rgb[i + k] * (1 - a) + c[k] * a)
  }
  /** A rounded rectangle in layout px, softened at its edges. */
  rect(x: number, y: number, w: number, h: number, r: number, c: RGBA) {
    const [X, Y, W, H, R] = [x, y, w, h, Math.min(r, w / 2, h / 2)].map((n) => n * Z)
    const [mx, my, hx, hy] = [X + W / 2, Y + H / 2, W / 2 - R, H / 2 - R]
    for (let py = Math.floor(Y); py < Math.ceil(Y + H); py++)
      for (let px = Math.floor(X); px < Math.ceil(X + W); px++) {
        // Signed distance to the rounded box: negative inside.
        const qx = Math.abs(px + 0.5 - mx) - hx
        const qy = Math.abs(py + 0.5 - my) - hy
        const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R
        const cover = Math.max(0, Math.min(1, 0.5 - d))
        this.blend(px, py, c, cover)
      }
  }
  /** The icon at `size` layout px with its top left at x, y, from its nearest drawing. */
  icon(icon: Icon, size: number, x: number, y: number, c: RGBA) {
    const master = nearestMaster(sizesOf(icon), size)
    const shapes = shapesFor(icon, master).filter((s) => !s.hidden)
    const r = rasterize(shapes, master, icon.variants[master].strokeWidth, (size * Z) / master, 3)
    const ox = Math.round(x * Z)
    const oy = Math.round(y * Z)
    for (let py = 0; py < r.h; py++) for (let px = 0; px < r.w; px++) this.blend(ox + px, oy + py, c, r.ink[py * r.w + px] / 255)
  }
}

/** The PNG and a note on what it shows, including any colour it could not read. */
export function renderThemePng(icon: Icon, theme: Theme, deflate: (b: Uint8Array) => Uint8Array): { png: Uint8Array; note: string } {
  const unread = new Set<string>()
  const col = (v: string): RGBA => {
    const c = parseColor(v)
    if (c) return c
    unread.add(v)
    return [128, 128, 128, 1]
  }
  const s = theme.sizes
  const pad = 16
  const gap = 14
  const bandH = Math.max(s.xl, s.md + 24, 44) + pad * 2
  const card = { w: 12 + s.sm + 10 + s.md + 12, h: Math.max(s.sm, s.md) + 24 }
  const button = { w: s.md + 28, h: s.md + 16 }
  const width = pad + SIZE_ROLES.reduce((n, r) => n + s[r] + gap, 0) + 10 + card.w + gap + button.w + gap + s.sm + pad
  const cv = new Canvas(Math.ceil(width * Z), Math.ceil(bandH * 2 * Z))

  const modes: Mode[] = ['light', 'dark']
  modes.forEach((mode, n) => {
    const c = theme[mode]
    const top = n * bandH
    const mid = top + bandH / 2
    cv.rect(0, top, width, bandH, 0, [...col(c.background).slice(0, 3), 1] as RGBA)
    let x = pad
    for (const r of SIZE_ROLES) {
      cv.icon(icon, s[r], x, mid - s[r] / 2, col(c.text))
      x += s[r] + gap
    }
    x += 10
    cv.rect(x, mid - card.h / 2, card.w, card.h, theme.radius, col(c.surface))
    cv.icon(icon, s.sm, x + 12, mid - s.sm / 2, col(c.textMuted))
    cv.icon(icon, s.md, x + 12 + s.sm + 10, mid - s.md / 2, col(c.text))
    x += card.w + gap
    cv.rect(x, mid - button.h / 2, button.w, button.h, button.h / 2, col(c.accent))
    cv.icon(icon, s.md, x + 14, mid - s.md / 2, col(c.onAccent))
    x += button.w + gap
    cv.icon(icon, s.sm, x, mid - s.sm / 2, col(c.danger))
  })

  const sizes = SIZE_ROLES.map((r) => `${r} ${s[r]}`).join(', ')
  const masters = [...new Set(SIZE_ROLES.map((r) => nearestMaster(sizesOf(icon), s[r])))].join(', ')
  let note = `${icon.name} in ${theme.name}, shown ${Z}x. Top band light, bottom dark. Left to right: the role sizes (${sizes} px) in text colour; small in muted and medium in text on a surface card (radius ${theme.radius}); medium on an accent button; small in danger. Drawings used: ${masters}.`
  if (unread.size) note += ` Couldn't read ${[...unread].join(', ')} here, so those show as grey; the app's preview shows them properly.`
  return { png: toRgbPng(cv.w, cv.h, cv.rgb, deflate), note }
}
