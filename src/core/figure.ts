import { combine, outlineStroke } from './boolean'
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

export const POSES: Record<'stand' | 'walk' | 'run' | 'push' | 'sit' | 'wave', Pose> = {
  stand: { lean: 0, armNear: [8, 0], armFar: [-8, 0], legNear: [6, 0], legFar: [-6, 0] },
  walk: { lean: 6, armNear: [-24, 18], armFar: [26, 24], legNear: [24, -12], legFar: [-22, -16] },
  run: { lean: 16, armNear: [-45, 85], armFar: [50, 85], legNear: [62, -95], legFar: [-36, -72] },
  // Leaning into something in front: arms out level, back leg long, front knee bent.
  push: { lean: 32, armNear: [100, -10], armFar: [62, 30], legNear: [40, -50], legFar: [-28, 0] },
  sit: { lean: 0, armNear: [20, 60], armFar: [10, 60], legNear: [90, -90], legFar: [85, -85] },
  wave: { lean: 0, armNear: [150, 30], armFar: [-8, 0], legNear: [6, 0], legFar: [-6, 0] },
}

/** Pose names, for prompts and checks. */
export const POSE_NAMES = Object.keys(POSES) as (keyof typeof POSES)[]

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

type Skeleton = { head: Pt; neck: Pt; hip: Pt; shoulder: Pt; up: Pt; arms: [Pt, Pt, Pt][]; legs: [Pt, Pt, Pt][] }

/** The joints of a pose, in bone units, hip at the origin. Near limb first in each pair. */
function skeleton(pose: Pose, headR: number, headGap: number): Skeleton {
  const hip: Pt = { x: 0, y: 0 }
  const up = dir(180 + pose.lean)
  const neck = add(hip, up, BONES.torso)
  const shoulder = add(neck, up, -0.9)
  const head = add(neck, up, headR + headGap)
  const limb = (root: Pt, [a, b]: [number, number], l1: number, l2: number): [Pt, Pt, Pt] => {
    const mid = add(root, dir(a), l1)
    return [root, mid, add(mid, dir(a + b), l2)]
  }
  return {
    head,
    neck,
    hip,
    shoulder,
    up,
    arms: [limb(shoulder, pose.armNear, BONES.upperArm, BONES.forearm), limb(shoulder, pose.armFar, BONES.upperArm, BONES.forearm)],
    legs: [limb(hip, pose.legNear, BONES.thigh, BONES.shin), limb(hip, pose.legFar, BONES.thigh, BONES.shin)],
  }
}

/** Fit a drawing into `box`, centred, keeping its proportions. */
function fitInto(s: Shape, box: Box): Shape {
  const b = boundsOf([s])!
  const k = Math.min(box.w / b.w, box.h / b.h)
  const ox = box.x + (box.w - b.w * k) / 2
  const oy = box.y + (box.h - b.h * k) / 2
  const r3 = (v: number) => Math.round(v * 1000) / 1000
  return mapPoints(s, (p) => ({ x: r3(ox + (p.x - b.x) * k), y: r3(oy + (p.y - b.y) * k) }))
}

const unite = (pieces: Shape[]): Shape | null => (pieces.length === 1 ? pieces[0] : combine(pieces, 'unite'))

/**
 * The figure fitted into `box`, centred, keeping its proportions. `thickness` is the limb
 * width in canvas pixels (about two strokes reads well); the head scales with the body.
 * The far arm and leg sit behind the body with a gap of `gap` canvas pixels cut round the
 * body where they cross it, so the limbs stay readable instead of merging into one blob.
 * Pass 0 to let them merge.
 */
export function makeFigure(pose: Pose, box: Box, thickness?: number, gap?: number): Shape {
  const sk = skeleton(pose, BONES.headR, BONES.headGap)
  const { head, neck, hip, up, arms, legs } = sk

  // Work out the scale first from a rough outline, so the limb width can be given in canvas px.
  const pts = [head, neck, hip, ...arms.flat(), ...legs.flat()]
  const roughW = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)) + BONES.headR * 2
  const roughH = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y)) + BONES.headR * 2
  const scale = Math.min(box.w / roughW, box.h / roughH)
  const w = (thickness ?? Math.max(1.5, 2.2 * scale)) / scale
  const apart = (gap ?? Math.max(0.75, w * scale * 0.45)) / scale

  // The torso's rounded top stops at the neck, so a gap is left under the head.
  const torsoW = w * 1.25
  const bones = ([a, b, c]: [Pt, Pt, Pt]) => [piece([capsule(a, b, w)]), piece([capsule(b, c, w)])]
  // The head joins the front too, so a raised arm that touches it merges rather than cutting a hole.
  const front = unite([piece([capsule(hip, add(neck, up, -torsoW / 2), torsoW)]), ...bones(arms[0]), ...bones(legs[0]), piece([circle(head, BONES.headR)])])
  if (!front) throw new Error('the pose folded the figure into nothing')
  let back = unite([...bones(arms[1]), ...bones(legs[1])])
  if (back && apart > 0) {
    // Cut the far limbs back from the body by the gap, and drop crumbs too small to read.
    const grown = outlineStroke({ ...front, stroke: true }, apart * 2)
    const cut = grown ? combine([back, grown], 'subtract') : back
    // A long thin sliver (a far arm almost hidden behind the near one) reads as a stray line, so
    // it goes too: what's left of a limb has to be about as thick as a limb.
    const area = (c: Contour) => Math.abs(c.nodes.reduce((a, n, i) => { const m = c.nodes[(i + 1) % c.nodes.length]; return a + n.x * m.y - m.x * n.y }, 0)) / 2
    const kept = cut ? cut.contours.filter((c) => { const b = boundsOf([{ ...cut, contours: [c] }]); return !!b && Math.max(b.w, b.h) >= w * 1.5 && area(c) >= w * w * 1.2 }) : []
    back = kept.length ? { ...cut!, contours: kept } : null
  }
  const merged = back ? unite([front, back]) : front
  if (!merged) throw new Error('the pose folded the figure into nothing')
  return fitInto({ ...merged, fill: true, stroke: false }, box)
}

// A stick figure's head is about a quarter of its height, so it reads at 16 and 24 px.
const STICK_HEAD = 3

/**
 * A stick figure for outline libraries: the same skeleton as makeFigure, drawn as single
 * stroked lines (torso, two-part arms and legs) at the icon's stroke width, with a round head
 * about a quarter of the height and a small gap under it. One stroked shape, fitted into `box`.
 */
export function makeStick(pose: Pose, box: Box): Shape {
  const sk = skeleton(pose, STICK_HEAD, 1)
  const node = (p: Pt): PathNode => ({ x: p.x, y: p.y, r: 0 })
  const line = (...ps: Pt[]): Contour => ({ closed: false, nodes: ps.map(node) })
  const contours: Contour[] = [
    circle(sk.head, STICK_HEAD),
    line(sk.neck, sk.hip),
    ...sk.arms.map(([a, b, c]) => line(a, b, c)),
    ...sk.legs.map(([a, b, c]) => line(a, b, c)),
  ]
  return fitInto({ id: uid(), contours, fill: false, stroke: true }, box)
}
