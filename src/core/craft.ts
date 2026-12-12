import type { Finding } from './checks'
import { boundsOf } from './geometry'
import { classify, keylineSize } from './guideRules'
import type { Shape } from './model'
import { rasterize } from './render'

/**
 * Checks for the craft that icon designers apply by eye, written as rules (see the
 * icon-guidelines skill for where each comes from). All of them are warnings: each can be
 * broken on purpose, so they're advice for the person and the model, never a reason to refuse.
 *
 * - Keylines: a circle looks smaller than a square of the same width, so the basic shapes get
 *   different sizes to look equal: at 24 px, a circle 20 across, a square 18, rectangles 20 by 16.
 * - Overshoot: a round edge on the same line as a flat one looks short of it; let it pass the
 *   line by a quarter to half a pixel.
 * - Smooth joins: where a curve flows through a point, its handles line up; a slight kink
 *   there reads as a dent.
 * - Balance: the ink's weight sits near the middle of the canvas.
 * (Snapping straight edges to the pixel grid is the half-pixel check in checks.ts. The keyline
 * check runs on drafts only: in the editor, the Style fit in fit.ts already compares an icon's
 * main shape with its keyline.)
 */

/** The drawing's outline with every hole filled: what the eye reads as its overall shape. */
function silhouette(shapes: Shape[], size: number, strokeWidth: number) {
  const scale = Math.max(2, Math.round(48 / size))
  const r = rasterize(shapes, size, strokeWidth, scale, 1)
  const { w, h } = r
  const outside = new Uint8Array(w * h)
  const stack: number[] = []
  for (let i = 0; i < w * h; i++) {
    const x = i % w
    const y = (i / w) | 0
    if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && r.ink[i] <= 127) {
      outside[i] = 1
      stack.push(i)
    }
  }
  while (stack.length) {
    const i = stack.pop()!
    const x = i % w
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= w * h || outside[j] || r.ink[j] > 127) continue
      outside[j] = 1
      stack.push(j)
    }
  }
  let area = 0
  let sx = 0
  let sy = 0
  let x0 = w
  let y0 = h
  let x1 = -1
  let y1 = -1
  for (let i = 0; i < w * h; i++) {
    if (outside[i]) continue
    const x = i % w
    const y = (i / w) | 0
    area++
    sx += x + 0.5
    sy += y + 0.5
    x0 = Math.min(x0, x)
    y0 = Math.min(y0, y)
    x1 = Math.max(x1, x)
    y1 = Math.max(y1, y)
  }
  if (!area) return null
  const bw = (x1 - x0 + 1) / scale
  const bh = (y1 - y0 + 1) / scale
  return { area: area / (scale * scale), bw, bh, cx: sx / area / scale, cy: sy / area / scale }
}

export function keylineCheck(shapes: Shape[], size: number): Finding | null {
  // The same test as the editor's Style fit: the biggest shape, when it's a keyline kind and fills much of the canvas.
  const main = shapes
    .map((s) => ({ s, b: boundsOf([s]) }))
    .filter((x) => x.b)
    .sort((x, y) => y.b!.w * y.b!.h - x.b!.w * x.b!.h)[0]
  const kind = main ? classify(main.s) : null
  if (!kind || !['square', 'circle', 'tall', 'wide'].includes(kind.k.id) || Math.max(kind.w, kind.h) < size * 0.5) return null
  // Only when that shape is the icon's outline: a house's body is a rectangle, but the house isn't.
  const all = boundsOf(shapes)!
  const b = main.b!
  if (Math.abs(all.w - b.w) > size / 24 || Math.abs(all.h - b.h) > size / 24) return null
  const [kw, kh] = keylineSize(kind.k, size)
  if (Math.max(Math.abs(kind.w - kw), Math.abs(kind.h - kh)) <= size / 24) return null
  const r = (n: number) => Math.round(n * 10) / 10
  return {
    level: 'warn',
    message: `The main ${kind.k.label.toLowerCase()} is ${r(kind.w)} × ${r(kind.h)}; its keyline is ${kw} × ${kh} at ${size} px. Basic shapes get different sizes so they look equal: a circle a little bigger than a square.`,
    ids: [main.s.id],
  }
}

/** Where a shape meets its top and bottom edge: along a flat line, or at the turn of a curve. */
function edges(s: Shape) {
  const b = boundsOf([s])
  if (!b) return null
  const at = (y: number) => {
    let flat = false
    let round = false
    for (const c of s.contours) {
      const m = c.nodes.length
      for (let i = 0; i < m; i++) {
        const a = c.nodes[i]
        if (Math.abs(a.y - y) > 0.02) continue
        const next = c.nodes[(i + 1) % m]
        const prev = c.nodes[(i - 1 + m) % m]
        const straight = (p: typeof a, q: typeof a) => !p.out && !q.in && Math.abs(q.y - y) < 0.02 && Math.abs(q.x - p.x) > 0.5
        if (straight(a, next) || straight(prev, a)) flat = true
        else if (a.in || a.out) round = true
      }
    }
    // A curve's extreme can fall between nodes; then it isn't at a node and reads as round.
    if (!flat && !round) round = s.contours.some((c) => c.nodes.some((n) => n.in || n.out))
    return flat ? 'flat' : round ? 'round' : null
  }
  return { top: b.y, bottom: b.y + b.h, topKind: at(b.y), bottomKind: at(b.y + b.h) }
}

export function overshootCheck(shapes: Shape[], size: number): Finding | null {
  const k = 24 / size
  const es = shapes.map((s) => ({ s, e: edges(s) })).filter((x): x is { s: Shape; e: NonNullable<ReturnType<typeof edges>> } => !!x.e)
  const flush: string[] = []
  for (const a of es)
    for (const b of es) {
      if (a === b) continue
      const line = (ya: number, yb: number) => Math.abs(ya - yb) * k < 0.1
      if ((a.e.bottomKind === 'round' && b.e.bottomKind === 'flat' && line(a.e.bottom, b.e.bottom)) || (a.e.topKind === 'round' && b.e.topKind === 'flat' && line(a.e.top, b.e.top))) flush.push(a.s.id)
    }
  if (!flush.length) return null
  return {
    level: 'warn',
    message: 'A round edge stops exactly on the same line as a flat one, so it looks short of it. Let round edges pass the line by a quarter to half a pixel.',
    ids: [...new Set(flush)],
  }
}

export function joinCheck(shapes: Shape[]): Finding | null {
  const bent: string[] = []
  for (const s of shapes)
    for (const c of s.contours)
      for (const n of c.nodes) {
        if (!n.in || !n.out) continue
        const ax = n.x - n.in.x
        const ay = n.y - n.in.y
        const bx = n.out.x - n.x
        const by = n.out.y - n.y
        const la = Math.hypot(ax, ay)
        const lb = Math.hypot(bx, by)
        // Short handles barely shape the curve; only judge ones long enough to see.
        if (la < 0.3 || lb < 0.3) continue
        const turn = (Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)))) * 180) / Math.PI
        if (turn > 4 && turn < 25) bent.push(s.id)
      }
  if (!bent.length) return null
  return { level: 'warn', message: 'A curve bends slightly where it should flow through a point. Line its handles up so the curve stays smooth.', ids: [...new Set(bent)] }
}

export function balanceCheck(shapes: Shape[], size: number, strokeWidth: number): Finding | null {
  const s = silhouette(shapes, size, strokeWidth)
  if (!s) return null
  const off = Math.hypot(s.cx - size / 2, s.cy - size / 2) / size
  if (off <= 0.08) return null
  const side = Math.abs(s.cx - size / 2) > Math.abs(s.cy - size / 2) ? (s.cx < size / 2 ? 'left' : 'right') : s.cy < size / 2 ? 'top' : 'bottom'
  return { level: 'warn', message: `The ink's weight leans to the ${side}. Unless that's the point of the icon, move or balance it toward the middle.` }
}

export function craftChecks(shapes: Shape[], size: number, strokeWidth: number): Finding[] {
  const shown = shapes.filter((s) => !s.hidden)
  if (!shown.length) return []
  return [overshootCheck(shown, size), joinCheck(shown), balanceCheck(shown, size, strokeWidth)].filter((f): f is Finding => !!f)
}
