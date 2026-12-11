import { combine } from './boolean'
import { boundsOf, mapPoints, type Box } from './geometry'
import { uid, type Contour, type PathNode, type Pt, type Shape } from './model'

/**
 * A person, posed by joint angles and drawn as rounded limbs merged into one filled shape with
 * a separate round head: the pictogram style of most run and walk icons. Angles are degrees
 * from straight down; positive swings forward (the figure faces right). Elbows and knees bend
 * relative to the limb above them.
 */
export type Pose = {
  lean: number
  /** Near and far arm: shoulder, then elbow. */
  armNear: [number, number]
  armFar: [number, number]
  /** Near and far leg: hip, then knee (negative bends back, like a real knee). */
  legNear: [number, number]
  legFar: [number, number]
}

export const POSES: Record<'stand' | 'walk' | 'run', Pose> = {
  stand: { lean: 0, armNear: [8, 0], armFar: [-8, 0], legNear: [6, 0], legFar: [-6, 0] },
  walk: { lean: 6, armNear: [-24, 18], armFar: [26, 24], legNear: [24, -12], legFar: [-22, -16] },
  run: { lean: 16, armNear: [-45, 85], armFar: [50, 85], legNear: [62, -95], legFar: [-36, -72] },
}

// Proportions in a figure about 20 units tall: the 24 px canvas less its padding.
const BONES = { torso: 7, upperArm: 4.2, forearm: 3.6, thigh: 5.2, shin: 5, headR: 2.1, headGap: 0.7 }
const KAPPA = 0.5522847498

const dir = (deg: number): Pt => ({ x: Math.sin((deg * Math.PI) / 180), y: Math.cos((deg * Math.PI) / 180) })
const add = (a: Pt, b: Pt, k = 1): Pt => ({ x: a.x + b.x * k, y: a.y + b.y * k })

/** A stadium from a to b, `w` wide, as four straight sides and four quarter arcs. */
function capsule(a: Pt, b: Pt, w: number): Contour {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1e-6
  const u = { x: (b.x - a.x) / len, y: (b.y - a.y) / len }
  const n = { x: -u.y, y: u.x }
  const r = w / 2
  const k = r * KAPPA
  const at = (c: Pt, along: number, across: number): Pt => add(add(c, u, along), n, across)
  const p = (c: Pt, along: number, across: number, inH: [number, number] | null, outH: [number, number] | null): PathNode => ({
    ...at(c, along, across),
    in: inH ? at(c, inH[0], inH[1]) : undefined,
    out: outH ? at(c, outH[0], outH[1]) : undefined,
    r: 0,
  })
  return {
    closed: true,
    nodes: [
      p(a, 0, r, [-k, r], null),
      p(b, 0, r, null, [k, r]),
      p(b, r, 0, [r, k], [r, -k]),
      p(b, 0, -r, [k, -r], null),
      p(a, 0, -r, null, [-k, -r]),
      p(a, -r, 0, [-r, -k], [-r, k]),
    ],
  }
}

function circle(c: Pt, r: number): Contour {
  const k = r * KAPPA
  const n = (x: number, y: number, ix: number, iy: number, ox: number, oy: number): PathNode => ({ x, y, in: { x: ix, y: iy }, out: { x: ox, y: oy }, r: 0 })
  return {
    closed: true,
    nodes: [n(c.x, c.y - r, c.x - k, c.y - r, c.x + k, c.y - r), n(c.x + r, c.y, c.x + r, c.y - k, c.x + r, c.y + k), n(c.x, c.y + r, c.x + k, c.y + r, c.x - k, c.y + r), n(c.x - r, c.y, c.x - r, c.y + k, c.x - r, c.y - k)],
  }
}

const piece = (contours: Contour[]): Shape => ({ id: uid(), contours, fill: true, stroke: false })

/**
 * The figure fitted into `box`, centred, keeping its proportions. `thickness` is the limb
 * width in canvas pixels (about two strokes reads well); the head scales with the body.
 */
export function makeFigure(pose: Pose, box: Box, thickness?: number): Shape {
  const hip: Pt = { x: 0, y: 0 }
  const up = dir(180 + pose.lean)
  const neck = add(hip, up, BONES.torso)
  const shoulder = add(neck, up, -0.9)
  const head = add(neck, up, BONES.headR + BONES.headGap)

  const limb = (root: Pt, [a, b]: [number, number], l1: number, l2: number): [Pt, Pt, Pt] => {
    const mid = add(root, dir(a), l1)
    return [root, mid, add(mid, dir(a + b), l2)]
  }
  const arms = [limb(shoulder, pose.armNear, BONES.upperArm, BONES.forearm), limb(shoulder, pose.armFar, BONES.upperArm, BONES.forearm)]
  const legs = [limb(hip, pose.legNear, BONES.thigh, BONES.shin), limb(hip, pose.legFar, BONES.thigh, BONES.shin)]

  // Work out the scale first from a rough outline, so the limb width can be given in canvas px.
  const pts = [head, neck, hip, ...arms.flat(), ...legs.flat()]
  const roughW = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)) + BONES.headR * 2
  const roughH = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)) + BONES.headR * 2
  const scale = Math.min(box.w / roughW, box.h / roughH)
  const w = (thickness ?? Math.max(1.5, 2.2 * scale)) / scale

  // The torso's rounded top stops at the neck, so a gap is left under the head.
  const torsoW = w * 1.25
  const parts = [
    piece([capsule(hip, add(neck, up, -torsoW / 2), torsoW)]),
    ...[...arms, ...legs].flatMap(([a, b, c]) => [piece([capsule(a, b, w)]), piece([capsule(b, c, w)])]),
  ]
  // The head joins the union too, so a raised arm that touches it merges rather than cutting a hole.
  const merged = combine([...parts, piece([circle(head, BONES.headR)])], 'unite')
  if (!merged) throw new Error('the pose folded the figure into nothing')
  const whole: Shape = { ...merged, fill: true, stroke: false }

  const b = boundsOf([whole])!
  const k = Math.min(box.w / b.w, box.h / b.h)
  const ox = box.x + (box.w - b.w * k) / 2
  const oy = box.y + (box.h - b.h * k) / 2
  const r3 = (v: number) => Math.round(v * 1000) / 1000
  return mapPoints(whole, (p) => ({ x: r3(ox + (p.x - b.x) * k), y: r3(oy + (p.y - b.y) * k) }))
}
