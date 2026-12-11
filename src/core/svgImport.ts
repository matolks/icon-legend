import type { Contour, PathNode, Pt, Shape } from './model'

/**
 * Read an SVG icon into shapes, close enough to show Claude a look to match. Paths, circles,
 * ellipses, rects, lines, polylines and polygons are read; transforms, masks, clip paths and
 * text are not. Everything is scaled from the viewBox to `size`. Fill and stroke come from
 * each element, then from the <svg> tag, as SVG does.
 */
export function svgToShapes(text: string, size: number): Shape[] {
  const root = /<svg\b([^>]*)>/i.exec(text)
  if (!root) return []
  const top = attrs(root[1])
  const box = (top.viewBox ?? '').trim().split(/[\s,]+/).map(Number)
  const [vx, vy, vw, vh] = box.length === 4 && box.every(Number.isFinite) ? box : [0, 0, num(top.width, 24), num(top.height, 24)]
  const k = size / Math.max(vw, vh, 1e-6)
  const at = (x: number, y: number): Pt => ({ x: round((x - vx) * k), y: round((y - vy) * k) })

  const out: Shape[] = []
  const body = text.slice(root.index + root[0].length).replace(/<(defs|mask|clipPath|title|desc|style)\b[\s\S]*?<\/\1>/gi, '')
  for (const m of body.matchAll(/<(path|circle|ellipse|rect|line|polyline|polygon)\b([^>]*)\/?>/gi)) {
    const a = attrs(m[2])
    const contours = read(m[1].toLowerCase(), a, at, k)
    if (!contours.length) continue
    const fill = paint(a.fill ?? styleOf(a, 'fill') ?? top.fill, true)
    const stroke = paint(a.stroke ?? styleOf(a, 'stroke') ?? top.stroke, false)
    if (!fill && !stroke) continue
    out.push({ id: `svg-${out.length + 1}`, contours, fill, stroke })
  }
  return out
}

const round = (n: number) => Math.round(n * 100) / 100
const num = (s: string | undefined, d = 0) => {
  const n = parseFloat(s ?? '')
  return Number.isFinite(n) ? n : d
}
const paint = (v: string | undefined, dflt: boolean) => (v === undefined ? dflt : v.trim().toLowerCase() !== 'none' && v.trim() !== 'transparent')

function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of s.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) out[m[1]] = m[3] ?? m[4] ?? ''
  return out
}

function styleOf(a: Record<string, string>, prop: string): string | undefined {
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(a.style ?? '')
  return m?.[1].trim()
}

const KAPPA = 0.5523

function ellipse(cx: number, cy: number, rx: number, ry: number, at: (x: number, y: number) => Pt): Contour {
  const p = (x: number, y: number) => at(cx + x, cy + y)
  const n = (x: number, y: number, ix: number, iy: number, ox: number, oy: number): PathNode => ({ ...p(x, y), in: p(ix, iy), out: p(ox, oy), r: 0 })
  const a = rx * KAPPA
  const b = ry * KAPPA
  return {
    closed: true,
    nodes: [n(0, -ry, -a, -ry, a, -ry), n(rx, 0, rx, -b, rx, b), n(0, ry, a, ry, -a, ry), n(-rx, 0, -rx, b, -rx, -b)],
  }
}

function read(tag: string, a: Record<string, string>, at: (x: number, y: number) => Pt, k: number): Contour[] {
  if (tag === 'circle') return num(a.r) > 0 ? [ellipse(num(a.cx), num(a.cy), num(a.r), num(a.r), at)] : []
  if (tag === 'ellipse') return num(a.rx) > 0 && num(a.ry) > 0 ? [ellipse(num(a.cx), num(a.cy), num(a.rx), num(a.ry), at)] : []
  if (tag === 'line') return [{ closed: false, nodes: [{ ...at(num(a.x1), num(a.y1)), r: 0 }, { ...at(num(a.x2), num(a.y2)), r: 0 }] }]
  if (tag === 'polyline' || tag === 'polygon') {
    const v = (a.points ?? '').trim().split(/[\s,]+/).map(Number).filter(Number.isFinite)
    const nodes: PathNode[] = []
    for (let i = 0; i + 1 < v.length; i += 2) nodes.push({ ...at(v[i], v[i + 1]), r: 0 })
    return nodes.length >= 2 ? [{ closed: tag === 'polygon', nodes }] : []
  }
  if (tag === 'rect') {
    const x = num(a.x)
    const y = num(a.y)
    const w = num(a.width)
    const h = num(a.height)
    if (w <= 0 || h <= 0) return []
    const r = Math.min(num(a.rx, num(a.ry)), w / 2, h / 2) * k
    const c = (px: number, py: number): PathNode => ({ ...at(px, py), r: round(r) })
    return [{ closed: true, nodes: [c(x, y), c(x + w, y), c(x + w, y + h), c(x, y + h)] }]
  }
  return a.d ? pathContours(a.d, at) : []
}

/** Path data to contours. Quadratics and arcs become cubics. */
export function pathContours(d: string, at: (x: number, y: number) => Pt): Contour[] {
  const out: Contour[] = []
  let nodes: PathNode[] = []
  let i = 0
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  let lastC: Pt | null = null
  let lastQ: Pt | null = null
  let cmd = ''

  const skip = () => {
    while (i < d.length && /[\s,]/.test(d[i])) i++
  }
  const number = (): number | null => {
    skip()
    const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(d.slice(i))
    if (!m) return null
    i += m[0].length
    return parseFloat(m[0])
  }
  const flag = (): number | null => {
    skip()
    if (d[i] === '0' || d[i] === '1') return Number(d[i++])
    return null
  }
  const finish = (closed: boolean) => {
    if (nodes.length >= 2 || (closed && nodes.length >= 1)) {
      if (closed && nodes.length > 1) {
        const f = nodes[0]
        const l = nodes[nodes.length - 1]
        if (Math.abs(f.x - l.x) < 0.01 && Math.abs(f.y - l.y) < 0.01) {
          f.in = l.in
          nodes.pop()
        }
      }
      if (nodes.length >= 2) out.push({ closed, nodes })
    }
    nodes = []
  }
  const moveTo = (x: number, y: number) => {
    finish(false)
    cx = sx = x
    cy = sy = y
    nodes.push({ ...at(x, y), r: 0 })
  }
  const lineTo = (x: number, y: number) => {
    if (!nodes.length) nodes.push({ ...at(cx, cy), r: 0 })
    cx = x
    cy = y
    nodes.push({ ...at(x, y), r: 0 })
  }
  const curveTo = (x1: number, y1: number, x2: number, y2: number, x: number, y: number) => {
    if (!nodes.length) nodes.push({ ...at(cx, cy), r: 0 })
    nodes[nodes.length - 1].out = at(x1, y1)
    nodes.push({ ...at(x, y), in: at(x2, y2), r: 0 })
    cx = x
    cy = y
  }

  while (i < d.length) {
    skip()
    if (i >= d.length) break
    if (/[a-zA-Z]/.test(d[i])) cmd = d[i++]
    else if (!cmd) break
    const rel = cmd === cmd.toLowerCase()
    const C = cmd.toUpperCase()
    const ox = rel ? cx : 0
    const oy = rel ? cy : 0
    let wasC = false
    let wasQ = false
    if (C === 'Z') {
      cx = sx
      cy = sy
      finish(true)
      cmd = ''
      lastC = lastQ = null
      continue
    }
    if (C === 'M' || C === 'L' || C === 'T') {
      const x = number()
      const y = number()
      if (x === null || y === null) break
      if (C === 'M') {
        moveTo(ox + x, oy + y)
        cmd = rel ? 'l' : 'L'
      } else if (C === 'L') lineTo(ox + x, oy + y)
      else {
        const q: Pt = lastQ ? { x: 2 * cx - lastQ.x, y: 2 * cy - lastQ.y } : { x: cx, y: cy }
        quad(q.x, q.y, ox + x, oy + y)
        lastQ = q
        wasQ = true
      }
    } else if (C === 'H' || C === 'V') {
      const v = number()
      if (v === null) break
      if (C === 'H') lineTo((rel ? cx : 0) + v, cy)
      else lineTo(cx, (rel ? cy : 0) + v)
    } else if (C === 'C' || C === 'S') {
      const v: number[] = []
      for (let n = 0; n < (C === 'C' ? 6 : 4); n++) {
        const x = number()
        if (x === null) break
        v.push(x)
      }
      if (v.length < (C === 'C' ? 6 : 4)) break
      const c1 = C === 'C' ? { x: ox + v[0], y: oy + v[1] } : lastC ? { x: 2 * cx - lastC.x, y: 2 * cy - lastC.y } : { x: cx, y: cy }
      const rest = C === 'C' ? v.slice(2) : v
      const c2 = { x: ox + rest[0], y: oy + rest[1] }
      curveTo(c1.x, c1.y, c2.x, c2.y, ox + rest[2], oy + rest[3])
      lastC = c2
      wasC = true
    } else if (C === 'Q') {
      const v = [number(), number(), number(), number()]
      if (v.some((x) => x === null)) break
      const q: Pt = { x: ox + v[0]!, y: oy + v[1]! }
      quad(q.x, q.y, ox + v[2]!, oy + v[3]!)
      lastQ = q
      wasQ = true
    } else if (C === 'A') {
      const rx = number()
      const ry = number()
      const rot = number()
      const large = flag()
      const sweep = flag()
      const x = number()
      const y = number()
      if ([rx, ry, rot, large, sweep, x, y].some((v) => v === null)) break
      arc(rx!, ry!, rot!, large!, sweep!, ox + x!, oy + y!)
    } else break
    if (!wasC) lastC = null
    if (!wasQ) lastQ = null
  }
  finish(false)
  return out

  function quad(qx: number, qy: number, x: number, y: number) {
    curveTo(cx + (2 / 3) * (qx - cx), cy + (2 / 3) * (qy - cy), x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), x, y)
  }

  function arc(rx: number, ry: number, rot: number, large: number, sweep: number, x: number, y: number) {
    const x0 = cx
    const y0 = cy
    if (rx === 0 || ry === 0 || (x0 === x && y0 === y)) return lineTo(x, y)
    rx = Math.abs(rx)
    ry = Math.abs(ry)
    const phi = (rot * Math.PI) / 180
    const cos = Math.cos(phi)
    const sin = Math.sin(phi)
    const dx = (x0 - x) / 2
    const dy = (y0 - y) / 2
    const x1 = cos * dx + sin * dy
    const y1 = -sin * dx + cos * dy
    const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry)
    if (lambda > 1) {
      rx *= Math.sqrt(lambda)
      ry *= Math.sqrt(lambda)
    }
    const sign = large === sweep ? -1 : 1
    const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1
    const co = sign * Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)))
    const cxp = (co * rx * y1) / ry
    const cyp = (-co * ry * x1) / rx
    const ccx = cos * cxp - sin * cyp + (x0 + x) / 2
    const ccy = sin * cxp + cos * cyp + (y0 + y) / 2
    const angle = (ux: number, uy: number, vx: number, vy: number) => {
      const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
      return a
    }
    const t1 = angle(1, 0, (x1 - cxp) / rx, (y1 - cyp) / ry)
    let dt = angle((x1 - cxp) / rx, (y1 - cyp) / ry, (-x1 - cxp) / rx, (-y1 - cyp) / ry)
    if (!sweep && dt > 0) dt -= 2 * Math.PI
    if (sweep && dt < 0) dt += 2 * Math.PI
    const parts = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)))
    const step = dt / parts
    const h = (4 / 3) * Math.tan(step / 4)
    const point = (t: number) => ({ x: ccx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, y: ccy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos })
    const deriv = (t: number) => ({ x: -rx * Math.sin(t) * cos - ry * Math.cos(t) * sin, y: -rx * Math.sin(t) * sin + ry * Math.cos(t) * cos })
    let t = t1
    for (let n = 0; n < parts; n++) {
      const a = point(t)
      const da = deriv(t)
      const b = n === parts - 1 ? { x, y } : point(t + step)
      const db = deriv(t + step)
      curveTo(a.x + h * da.x, a.y + h * da.y, b.x - h * db.x, b.y - h * db.y, b.x, b.y)
      t += step
    }
  }
}
