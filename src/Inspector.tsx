import { useRef, useState, type ReactNode } from 'react'
import { AskPanel } from './AskPanel'
import { VersionsPanel } from './VersionsPanel'
import { StyleFitPanel } from './StyleFit'
import { Panel } from './Panel'
import { mirrorHalf, repeatSlice, flatten, hollow, liveLabel, makeLive, outlineStroke, relive, type BooleanOp, type LiveOp } from './core/boolean'
import { EMPTY, parseKey, type Selection } from './Canvas'
import { axisOf, lineAngle, lineFrame, scaleAbout, shapeD, symAt, symCenter, symCopies, symmetrize, type Sym, type SymMode, gridShapes, offGridEdges } from './core/geometry'
import { isMainMode, SymPicker } from './SymPicker'
import { alignShapes, boundsOf, cornerAngles, evenRadii, flipShapes, pivotFor, pivotOf, openAt, removeSides, joinEnds, mapPoints, rotateShapes, skewShapes, toDiamond, type Align, type EndRef } from './core/geometry'
import { sizesOf, uid, type Pt, type Shape } from './core/model'
import { regenerate, scaleTurned, SPECS, turnedFrame } from './core/shapes'
import { MatchPanel } from './MatchPanel'
import { classify } from './core/guideRules'
import { ShapeThumb } from './ShapePicker'
import type { Editor } from './store'

const COMBINE_OPS: { op: BooleanOp; label: string; title: string; glyph: ReactNode }[] = [
  {
    op: 'unite',
    label: 'Merge',
    title: 'Join the shapes into one outline',
    glyph: <path d="M1 1H10V6H15V15H6V10H1Z" fill="currentColor" />,
  },
  {
    op: 'subtract',
    label: 'Cut out',
    title: 'Remove the top shapes, and the area they cover, from the bottom shape',
    glyph: <><path d="M1 1H10V6H6V10H1Z" fill="currentColor" /><rect x="6.5" y="6.5" width="8" height="8" fill="none" stroke="currentColor" strokeDasharray="1.5 1.5" /></>,
  },
  {
    op: 'intersect',
    label: 'Keep overlap',
    title: 'Keep only the area where the shapes overlap',
    glyph: <><path d="M6 6H10V10H6Z" fill="currentColor" /><path d="M1.5 1.5H9.5V9.5H1.5ZM6.5 6.5H14.5V14.5H6.5Z" fill="none" stroke="currentColor" strokeDasharray="1.5 1.5" /></>,
  },
  {
    op: 'exclude',
    label: 'Exclude',
    title: 'Keep both shapes but leave the area where they overlap empty. Parts that stick out stay filled.',
    glyph: <path d="M1 1H10V6H6V10H1ZM10 6H15V15H6V10H10Z" fill="currentColor" />,
  },
]

/** A filled square with a ring cut into it. */
const CUT_LINE_GLYPH = <path d="M1 1H15V15H1ZM8 3.5A4.5 4.5 0 1 0 8 12.5A4.5 4.5 0 1 0 8 3.5ZM8 5A3 3 0 1 1 8 11A3 3 0 1 1 8 5Z" fill="currentColor" />

/** A ring and a filled square kept as they look. */
const DRAWN_GLYPH = <><circle cx="6" cy="6" r="4.25" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M8.5 8.5H15V15H8.5Z" fill="currentColor" /></>

/** A small filled square sitting in a hole a little bigger than it. */
const GAP_GLYPH = <path d="M1 1H15V15H1ZM5 5V14H14V5ZM7 7H12V12H7Z" fill="currentColor" />

/** A ring: a filled square hollowed out. */
const HOLLOW_GLYPH = <path d="M1.5 1.5H14.5V14.5H1.5ZM4 4V12H12V4Z" fill="currentColor" />

const BRIDGE_GLYPH = <path d="M5 1A3.5 3.5 0 0 1 7.6 6.8L11 10H15V15H1V10H5L1.9 6.8A3.5 3.5 0 0 1 5 1Z" fill="currentColor" />

/**
 * A small icon: `solid` is painted first and filled, `d` is outlined on top. `fill` fills `d`
 * too, and `cover` fills it with the panel colour so it hides what is behind it.
 */
function G({ d, solid, fill, cover }: { d?: string; solid?: string; fill?: boolean; cover?: boolean }) {
  const line = { stroke: 'currentColor', strokeWidth: 1.25, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      {solid && <path d={solid} fill="currentColor" {...line} />}
      {d && <path className={cover ? 'cover' : undefined} d={d} fill={fill ? 'currentColor' : cover ? 'var(--sheet)' : 'none'} {...line} />}
    </svg>
  )
}

function EyeGlyph({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" fill={open ? 'currentColor' : 'none'} />
      {!open && <path d="M2.5 13.5l11-11" />}
    </svg>
  )
}

/** A short name for a layer row: what it was made as, or what it looks like. */
function layerName(s: Shape): string {
  if (s.bool) return liveLabel(s.bool)
  if (s.gen) return SPECS[s.gen.type]?.label ?? 'Shape'
  if (s.contours.every((c) => !c.closed)) return s.contours.length === 1 && s.contours[0].nodes.length === 2 ? 'Line' : 'Open path'
  return classify(s)?.k.label ?? 'Path'
}

function LockGlyph({ open }: { open: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="7" rx="1.5" fill="currentColor" />
      <path d={open ? 'M5.5 7V5a2.5 2.5 0 0 1 5-0.5' : 'M5.5 7V5a2.5 2.5 0 0 1 5 0v2'} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  )
}

/** A labelled group of tool buttons joined into one strip. */
function Tools({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="tg" role="group" aria-label={label}>
      <span className="tg-label">{label}</span>
      <div className="tg-row">{children}</div>
    </div>
  )
}

function Tool({
  title, onClick, disabled, on, danger, children,
}: {
  title: string
  onClick: () => void
  disabled?: boolean
  on?: boolean
  danger?: boolean
  children: ReactNode
}) {
  const cls = ['tg-btn', on && 'on', danger && 'danger'].filter(Boolean).join(' ')
  return (
    <button className={cls} title={title} aria-label={title} aria-pressed={on} disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}

function Num({
  value, min, max, step, onBegin, onChange, label, slider,
}: {
  value: number
  min?: number
  max?: number
  step: number
  onBegin: () => void
  onChange: (v: number) => void
  label: string
  slider?: boolean
}) {
  const started = useRef(false)
  // What is being typed, and the value it stood for. It only shows while the value is still
  // that one: once the selection (or anything else) changes the value, the real one shows.
  const [draft, setDraft] = useState<{ text: string; at: number } | null>(null)
  const apply = (raw: string) => {
    const v = Number(raw)
    if (raw === '' || Number.isNaN(v)) return
    if (!started.current) {
      started.current = true
      onBegin()
    }
    onChange(v)
  }
  const end = () => {
    started.current = false
    setDraft(null)
  }
  const shown = Math.round(value * 100) / 100
  const typing = draft && (draft.text.trim() === '' || draft.text === '-' || Math.abs(draft.at - shown) < 0.005)
  return (
    <div className={slider ? 'num num-wide' : 'num'}>
      <label>
        <span>{label}</span>
        <input
          type="number"
          value={typing ? draft.text : shown}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            setDraft({ text: e.target.value, at: Math.round(Number(e.target.value) * 100) / 100 })
            apply(e.target.value)
          }}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          onBlur={end}
        />
      </label>
      {slider && (
        <input
          type="range"
          aria-label={label}
          value={shown}
          min={min}
          max={max}
          step={step}
          onChange={(e) => apply(e.target.value)}
          onPointerUp={end}
          onKeyUp={end}
        />
      )}
    </div>
  )
}

/** Work out which two open ends the current selection is asking to connect. */
function findEnds(shapes: Shape[], sel: Selection): [EndRef, EndRef] | null {
  const endOf = (key: string): EndRef | null => {
    const r = parseKey(key)
    const c = shapes.find((s) => s.id === r.shape)?.contours[r.c]
    if (!c || c.closed || (r.n !== 0 && r.n !== c.nodes.length - 1)) return null
    return { shape: r.shape, c: r.c, atStart: r.n === 0 }
  }
  if (sel.nodes.length === 2) {
    const a = endOf(sel.nodes[0])
    const b = endOf(sel.nodes[1])
    return a && b ? [a, b] : null
  }
  if (sel.nodes.length) return null
  const open = shapes
    .filter((s) => sel.shapes.includes(s.id))
    .flatMap((s) => s.contours.map((c, i) => ({ s, c, i })).filter((x) => !x.c.closed && x.c.nodes.length > 1))
  if (open.length === 1) {
    const { s, i } = open[0]
    return [{ shape: s.id, c: i, atStart: false }, { shape: s.id, c: i, atStart: true }]
  }
  if (open.length !== 2) return null
  let best: [EndRef, EndRef] | null = null
  let bestD = Infinity
  for (const aStart of [true, false])
    for (const bStart of [true, false]) {
      const pa = aStart ? open[0].c.nodes[0] : open[0].c.nodes[open[0].c.nodes.length - 1]
      const pb = bStart ? open[1].c.nodes[0] : open[1].c.nodes[open[1].c.nodes.length - 1]
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y)
      if (d < bestD) {
        bestD = d
        best = [
          { shape: open[0].s.id, c: open[0].i, atStart: aStart },
          { shape: open[1].s.id, c: open[1].i, atStart: bStart },
        ]
      }
    }
  return best
}

export function connectSelection(ed: Editor, sel: Selection, setSel: (s: Selection) => void): boolean {
  const ends = findEnds(ed.shapes, sel)
  if (!ends) return false
  ed.editShapes((all) => joinEnds(all, ends[0], ends[1]))
  setSel({ shapes: [ends[0].shape], nodes: [] })
  return true
}

/** Make symmetric's settings. They live in App, because the canvas draws the line too. */
export type SymControls = {
  /** Left ↔ right, top ↕ bottom, a line at another angle, or turns: shared with live Mirror. */
  mode: SymMode
  setMode: (m: SymMode) => void
  /** The last symmetry picked under More, which that button brings back. */
  moreMode: SymMode
  /** The symmetry where it sits: guessed for the selection, or where it was typed or dragged. */
  sym: Sym
  guessed: boolean
  setPoint: (p: Pt) => void
  /** Only mirror this stretch along the line; null mirrors the whole shape. Upright and level lines only. */
  band: [number, number] | null
  partOnly: boolean
  setPartOnly: (on: boolean) => void
  setBand: (b: [number, number]) => void
  setPreview: (keep: 'low' | 'high' | null) => void
  setOpen: (open: boolean) => void
  showLine: boolean
  setShowLine: (show: boolean) => void
  /** Live mirror: moving a point in Edit points moves its match across the line too. */
  mirrorOn: boolean
  setMirrorOn: (on: boolean) => void
}

/** Name the side of a line a direction points to: 'left', 'top', 'top left' and so on. */
function sideName(v: Pt): string {
  const a = (Math.atan2(v.y, v.x) * 180) / Math.PI // 0 right, 90 down
  const names = ['right', 'bottom right', 'bottom', 'bottom left', 'left', 'top left', 'top', 'top right']
  return names[((Math.round(a / 45) % 8) + 8) % 8]
}

/** The two sides of a mirror line, by name: 'low' is left or top, or that way for a slanted line. */
export function sideNames(angle: number): { low: string; high: string } {
  const { n } = lineFrame(angle)
  return { low: sideName({ x: -n.x, y: -n.y }), high: sideName(n) }
}

type Props = {
  ed: Editor
  sel: Selection
  setSel: (s: Selection) => void
  step: number
  say: (m: string) => void
  sym: SymControls
  onEnterGroup: (id: string) => void
}

export function Inspector({ ed, sel, setSel, step, say, sym, onEnterGroup }: Props) {
  const { size, shapes, icon, variant } = ed
  const selected = shapes.filter((s) => sel.shapes.includes(s.id))
  const box = boundsOf(selected)
  const isSource = size === icon.source
  const follows = variant.shapes === null

  const [keepRatio, setKeepRatio] = useState(false)
  const [scalePct, setScalePct] = useState('')
  const [hollowW, setHollowW] = useState<number | null>(null)
  const soft = selected.filter((s) => !s.locked && offGridEdges(s, variant.strokeWidth).length > 0)

  // Make symmetric. With one shape the line is the one shown on the canvas; with several,
  // each shape mirrors across its own middle unless a line was set.
  const symMode = sym.mode
  const symAxis = symMode.kind === 'mirror' ? axisOf(symMode.angle) : null
  const middle = symAxis === 'x' ? sym.sym.x === size / 2 : symAxis === 'y' ? sym.sym.y === size / 2 : sym.sym.x === size / 2 && sym.sym.y === size / 2
  // With several shapes and nothing set, Make symmetric evens out each shape across its own middle.
  const symHint = !sym.guessed ? 'set by you' : selected.length > 1 ? 'each shape’s middle' : middle ? 'canvas middle' : 'shape middle'
  const makeSymmetric = (keep: 'low' | 'high') => {
    let partial = false
    ed.editShapes((all) =>
      all.map((x) => {
        if (!sel.shapes.includes(x.id)) return x
        const at = selected.length === 1 || !sym.guessed ? sym.sym : symAt(symMode, symCenter([x], size))
        const whole = at.kind === 'turn' ? repeatSlice(x, at) : mirrorHalf(x, at, keep, sym.band ?? undefined)
        if (whole) return whole
        if (sym.band) partial = true
        return symmetrize(x, at, 0.5, keep)
      }),
    )
    if (partial) say('Only part works on closed or filled shapes, so open lines were mirrored whole.')
  }
  /** Add mirrored (or turned) copies of the selection, leaving the original as it is. */
  const mirrorCopy = () => {
    const copies = symCopies(selected, sym.sym).map((s) => ({ ...s, id: uid() }))
    ed.editShapes((all) => [...all, ...copies])
    setSel({ shapes: [...sel.shapes, ...copies.map((c) => c.id)], nodes: [] })
    say(`${copies.length > selected.length ? 'Turned copies' : 'Mirrored copy'} added and selected with the original: Merge joins them.`)
  }

  const nodeSet = new Set(sel.nodes)
  const radiusTargets = selected.flatMap((s) =>
    s.contours.flatMap((c, ci) =>
      c.nodes.flatMap((n, ni) => (nodeSet.size === 0 || nodeSet.has(`${s.id}:${ci}:${ni}`) ? [n.r] : [])),
    ),
  )
  const radius = radiusTargets.length ? Math.max(...radiusTargets) : 0

  const setRadius = (r: number) =>
    ed.editShapes(
      (all) =>
        all.map((s) =>
          !sel.shapes.includes(s.id)
            ? s
            : {
                ...s,
                contours: s.contours.map((c, ci) => ({
                  ...c,
                  nodes: c.nodes.map((n, ni) => (nodeSet.size === 0 || nodeSet.has(`${s.id}:${ci}:${ni}`) ? { ...n, r } : n)),
                })),
              },
        ),
      true,
    )

  /**
   * Per-corner editing for one closed shape with a handful of corners: each gets its own
   * radius box, labelled by the direction it points from the shape's middle.
   */
  const one = selected.length === 1 && !sel.nodes.length ? selected[0] : undefined
  const cornerList =
    one && !one.bool && one.contours.every((c) => c.closed) && box
      ? one.contours.flatMap((c, ci) => {
          const angles = cornerAngles(c)
          return c.nodes.flatMap((n, ni) => (angles[ni] === null ? [] : [{ ci, ni, n }]))
        })
      : []
  const showCorners = cornerList.length >= 3 && cornerList.length <= 8
  const ARROWS = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗']
  const arrowFor = (x: number, y: number) => {
    const a = Math.atan2(y - (box!.y + box!.h / 2), x - (box!.x + box!.w / 2))
    return ARROWS[(Math.round(a / (Math.PI / 4)) + 8) % 8]
  }
  const setCorner = (ci: number, ni: number, r: number) =>
    ed.editShapes(
      (all) =>
        all.map((x) =>
          x.id !== one!.id
            ? x
            : { ...x, contours: x.contours.map((c, k) => (k !== ci ? c : { ...c, nodes: c.nodes.map((n, j) => (j === ni ? { ...n, r: Math.max(0, r) } : n)) })) },
        ),
      true,
    )
  const evenOut = () =>
    ed.editShapes((all) =>
      all.map((x) =>
        x.id !== one!.id
          ? x
          : {
              ...x,
              contours: x.contours.map((c) => {
                const radii = evenRadii(c, radius)
                return { ...c, nodes: c.nodes.map((n, j) => ({ ...n, r: radii[j] })) }
              }),
            },
      ),
    )
  const uneven = showCorners && new Set(cornerList.map((k) => k.n.r)).size > 1

  // A turned shape's W and H are its own sides, so typing them doesn't slant it.
  const tf = selected.length === 1 && !sel.nodes.length ? turnedFrame(selected[0]) : null
  const shown = box && tf ? { ...box, w: tf.box.w, h: tf.box.h } : box

  const setBox = (key: 'x' | 'y' | 'w' | 'h', v: number) => {
    if (!box) return
    const sizing = key === 'w' || key === 'h'
    if (sizing && keepRatio) {
      // Ratio locked: the other side follows, and the top left corner stays put.
      const cur = shown![key]
      if (!cur) return
      const k = Math.max(0.01, v) / cur
      if (tf) {
        const mid = { x: tf.box.x + tf.box.w / 2, y: tf.box.y + tf.box.h / 2 }
        ed.editShapes((all) => all.map((s) => (s.id === selected[0].id ? scaleTurned(s, tf, k, k, mid) : s)), true)
      } else {
        ed.editShapes((all) => all.map((s) => (sel.shapes.includes(s.id) ? scaleAbout(s, k, { x: box.x, y: box.y }) : s)), true)
      }
      return
    }
    if (tf && sizing) {
      const sx = key === 'w' && tf.box.w ? Math.max(0.01, v) / tf.box.w : 1
      const sy = key === 'h' && tf.box.h ? Math.max(0.01, v) / tf.box.h : 1
      const mid = { x: tf.box.x + tf.box.w / 2, y: tf.box.y + tf.box.h / 2 }
      ed.editShapes((all) => all.map((s) => (s.id === selected[0].id ? scaleTurned(s, tf, sx, sy, mid) : s)), true)
      return
    }
    const next = { ...box, [key]: key === 'w' || key === 'h' ? Math.max(0.01, v) : v }
    const sx = box.w ? next.w / box.w : 1
    const sy = box.h ? next.h / box.h : 1
    ed.editShapes(
      (all) =>
        all.map((s) =>
          sel.shapes.includes(s.id)
            ? mapPoints(s, (p) => ({ x: next.x + (p.x - box.x) * sx, y: next.y + (p.y - box.y) * sy }))
            : s,
        ),
      true,
    )
  }

  const setPaint = (key: 'fill' | 'stroke', on: boolean) =>
    ed.editShapes((all) => all.map((s) => (sel.shapes.includes(s.id) ? { ...s, [key]: on } : s)))

  /** Grow or shrink the selection around its centre by `k`, keeping its proportions. */
  const scaleBy = (k: number) => {
    if (!box || !(k > 0) || k === 1) return
    transform((sh, c) => sh.map((s) => scaleAbout(s, k, c)))
  }
  const applyScale = () => {
    const v = Number(scalePct)
    setScalePct('')
    if (scalePct.trim() && v > 0) scaleBy(v / 100)
  }

  /** Apply a transform to the selected shapes around the centre of the selection. */
  const transform = (fn: (shapes: Shape[], c: { x: number; y: number }) => Shape[]) => {
    if (!box) return
    const c = { x: box.x + box.w / 2, y: box.y + box.h / 2 }
    const done = new Map(fn(selected, c).map((s) => [s.id, s]))
    ed.editShapes((all) => all.map((s) => done.get(s.id) ?? s))
  }
  const genShape = selected.length === 1 && !sel.nodes.length ? selected[0].gen && selected[0] : undefined
  const genSpec = genShape && SPECS[genShape.gen!.type]
  const setParam = (key: string, v: number) =>
    ed.editShapes((all) => all.map((s) => (s.id === genShape?.id ? regenerate(s, { [key]: v }) : s)), true)

  /** Two or more shapes line up with each other; a single shape lines up with the canvas. */
  const toCanvas = selected.length === 1
  const align = (how: Align) => {
    if (!box) return
    const ref = toCanvas ? { x: 0, y: 0, w: size, h: size } : box
    const done = new Map(alignShapes(selected, how, ref).map((s) => [s.id, s]))
    ed.editShapes((all) => all.map((s) => done.get(s.id) ?? s))
  }
  const ALIGNS: { how: Align; label: string; line: string; bars: string }[] = [
    { how: 'left', label: 'Align left', line: 'M2 1.5v13', bars: 'M4.5 4h8v3h-8zM4.5 9h5v3h-5z' },
    { how: 'center', label: 'Align centres', line: 'M8 1.5v13', bars: 'M3 4h10v3H3zM5 9h6v3H5z' },
    { how: 'right', label: 'Align right', line: 'M14 1.5v13', bars: 'M3.5 4h8v3h-8zM6.5 9h5v3h-5z' },
    { how: 'top', label: 'Align top', line: 'M1.5 2h13', bars: 'M4 4.5h3v8H4zM9 4.5h3v5H9z' },
    { how: 'middle', label: 'Align middles', line: 'M1.5 8h13', bars: 'M4 3h3v10H4zM9 5h3v6H9z' },
    { how: 'bottom', label: 'Align bottom', line: 'M1.5 14h13', bars: 'M4 3.5h3v8H4zM9 6.5h3v5H9z' },
  ]

  // Total turn of the selection, when every selected shape is turned the same amount.
  const angles = [...new Set(selected.map((s) => ((((s.turn?.angle ?? 0) % 360) + 540) % 360) - 180))]
  const turnedBy = angles.length === 1 ? angles[0] : null
  const anyTurned = selected.some((s) => s.turn && s.turn.angle % 360 !== 0)
  const straighten = () =>
    transform((sh) => sh.flatMap((s) => (s.turn && s.turn.angle % 360 !== 0 ? rotateShapes([s], pivotOf(s), -s.turn.angle) : [s])))

  const diamondable = selected.length > 0 && selected.every((s) => toDiamond(s))

  // Open lines can't be combined, unless they're filled: then they already read as closed shapes.
  const hasOpen = selected.some((s) => !s.fill && s.contours.some((c) => !c.closed))
  const canCombine = selected.length >= 2 && !hasOpen
  const canConnect = findEnds(shapes, sel) !== null

  const live = selected.length === 1 && selected[0].bool ? selected[0] : undefined
  const strokeW = ed.variant.strokeWidth
  const fmtN = (n: number) => String(Math.round(n * 100) / 100)
  // Holes in a filled shape aren't stroked, so they keep their size. Notches cut into its
  // outer edge still are, so narrow ones can close up under the stroke.
  const strokeHidesCuts = selected.some((s) => s.fill && s.stroke && s.bool?.op === 'subtract')
  /** Switch a combination's operation. `line` makes a cut-out cut along outlines that wide. */
  const setOp = (op: LiveOp, line = 0, gap = 0) => {
    if (!live) return
    if (op === 'bridge' && live.bool!.children.length !== 2) return say('Bridge needs exactly two pieces.')
    ed.editShapes((all) => all.flatMap((s) => (s.id === live.id ? relive(s, s.bool!.children, op, line, gap) : [s])))
  }
  const setGap = (gap: number) =>
    live && ed.editShapes((all) => all.flatMap((s) => (s.id === live.id ? relive(s, s.bool!.children, 'subtract', undefined, Math.max(0.05, gap)) : [s])), true)
  const isGapCut = !!(live?.bool!.op === 'subtract' && live.bool!.gap)
  const isLineCut = !!(live?.bool!.op === 'subtract' && live.bool!.line)
  const isDrawnMerge = !!(live?.bool!.op === 'unite' && live.bool!.line)

  /**
   * Cut out cuts the other shapes out of one base shape. Stacking order is easy to get wrong
   * without seeing it, so the base is the biggest selected shape: the thing being cut.
   */
  const biggestFirst = (list: Shape[]) => {
    const area = (x: Shape) => {
      const b = boundsOf([x])
      return b ? b.w * b.h : 0
    }
    const base = list.reduce((a, b) => (area(b) > area(a) ? b : a))
    return [base, ...list.filter((x) => x !== base)]
  }

  const runCombine = (op: BooleanOp | 'bridge' | 'cutline' | 'drawn' | 'gap') => {
    if (op === 'bridge' && selected.length !== 2) return say('Select exactly two shapes to bridge.')
    const made =
      op === 'gap'
        ? makeLive(biggestFirst(selected), 'subtract', undefined, strokeW)
        : op === 'cutline'
        ? makeLive(biggestFirst(selected), 'subtract', strokeW)
        : op === 'drawn'
          ? makeLive(selected, 'unite', strokeW)
          : makeLive(op === 'subtract' ? biggestFirst(selected) : selected, op)
    if (!made && op === 'bridge') return say('One shape hides the other, so there is nothing to bridge.')
    if (!made) return say('That would leave nothing, so the shapes were kept.')
    const firstIndex = shapes.findIndex((s) => sel.shapes.includes(s.id))
    ed.editShapes((all) => {
      const rest = all.filter((s) => !sel.shapes.includes(s.id))
      const at = all.slice(0, firstIndex).filter((s) => !sel.shapes.includes(s.id)).length
      return [...rest.slice(0, at), made, ...rest.slice(at)]
    })
    setSel({ shapes: [made.id], nodes: [] })
  }

  const hollowWidth = hollowW ?? strokeW
  const canHollow = selected.length > 0 && selected.every((s) => s.contours.every((c) => c.closed))
  const runHollow = () => {
    let failed = 0
    ed.editShapes((all) =>
      all.map((x) => {
        if (!sel.shapes.includes(x.id)) return x
        const made = hollow(x, hollowWidth)
        if (!made) failed++
        return made ?? x
      }),
    )
    if (failed) say('A shape too thin for that width was left as it was.')
  }

  /** Turn `flag` on or off for these shapes. Turning it on drops them from the selection. */
  const setFlag = (flag: 'locked' | 'hidden', ids: string[], on: boolean) => {
    ed.editShapes((all) =>
      all.map((s) => {
        if (!ids.includes(s.id)) return s
        const { [flag]: _old, ...rest } = s
        return on ? { ...rest, [flag]: true } : rest
      }),
    )
    if (on) setSel({ shapes: sel.shapes.filter((id) => !ids.includes(id)), nodes: [] })
  }
  const hiddenCount = shapes.filter((s) => s.hidden).length

  return (
    <aside className="inspector" aria-label="Properties">
      {selected.length > 0 && box ? (
        <>
          {(sel.segs?.length ?? 0) > 0 && (
            <Panel id="sides" title={`${sel.segs!.length} ${sel.segs!.length === 1 ? 'side' : 'sides'} selected`}>
              <div className="row">
                <button
                  className="primary"
                  onClick={() => {
                    ed.editShapes((all) => removeSides(all, sel.segs!))
                    setSel({ shapes: sel.shapes, nodes: [] })
                  }}
                >
                  Delete {sel.segs!.length === 1 ? 'side' : 'sides'}
                </button>
              </div>
              <p className="hint">The points at each end stay; the path opens where a side is removed. Shift-click to pick more sides. ⌫ works too.</p>
            </Panel>
          )}
          {sel.nodes.length === 1 && (
            <Panel id="point" title="Point">
              <div className="row">
                <button
                  title="Split the path at this point: a closed shape gets two ends here, a line splits in two"
                  onClick={() => {
                    const r = parseKey(sel.nodes[0])
                    ed.editShapes((all) =>
                      all.map((x) => (x.id !== r.shape ? x : { ...x, contours: x.contours.flatMap((c, ci) => (ci === r.c ? openAt(c, r.n) : [c])) })),
                    )
                    setSel({ shapes: sel.shapes, nodes: [] })
                  }}
                >
                  Open at this point
                </button>
              </div>
            </Panel>
          )}
          <Panel id="shape" title={sel.nodes.length ? `${sel.nodes.length} ${sel.nodes.length === 1 ? 'point' : 'points'}` : selected.length === 1 ? layerName(selected[0]) : `${selected.length} shapes`}>
            <div className="paint-row">
              <Tools label="Paint">
                <Tool title="Fill the inside" on={selected.every((s) => s.fill)} onClick={() => setPaint('fill', !selected.every((s) => s.fill))}>
                  <G d="M3 3h10v10H3z" fill />
                  Fill
                </Tool>
                <Tool title="Draw the outline" on={selected.every((s) => s.stroke)} onClick={() => setPaint('stroke', !selected.every((s) => s.stroke))}>
                  <G d="M3 3h10v10H3z" />
                  Stroke
                </Tool>
              </Tools>
              {selected.some((s) => s.stroke) && (
                <button
                  className="outline-btn"
                  title="Turn the stroke into real filled shape, so the shape is exactly the ink you see. Cuts then take out exactly what they cover. The stroke can't be adjusted afterwards (⌘Z undoes it)."
                  onClick={() =>
                    ed.editShapes((all) =>
                      all.map((x) => (sel.shapes.includes(x.id) && x.stroke ? (outlineStroke(x, ed.variant.strokeWidth) ?? x) : x)),
                    )
                  }
                >
                  Outline stroke
                </button>
              )}
            </div>
            <div className="boxgrid" key={sel.shapes.join(',')}>
              <Num label="X" value={shown!.x} step={step || 0.25} onBegin={ed.checkpoint} onChange={(v) => setBox('x', v)} />
              <Num label="Y" value={shown!.y} step={step || 0.25} onBegin={ed.checkpoint} onChange={(v) => setBox('y', v)} />
              <span />
              <Num label="W" value={shown!.w} step={step || 0.25} onBegin={ed.checkpoint} onChange={(v) => setBox('w', v)} />
              <Num label="H" value={shown!.h} step={step || 0.25} onBegin={ed.checkpoint} onChange={(v) => setBox('h', v)} />
              <button
                className={keepRatio ? 'ratio on' : 'ratio'}
                aria-pressed={keepRatio}
                title={keepRatio ? 'Width and height change together' : 'Lock the ratio so width and height change together'}
                onClick={() => setKeepRatio(!keepRatio)}
              >
                <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true">
                  {keepRatio ? (
                    <path d="M6.5 9.5l3-3M5 7.5L3.8 8.7a2.5 2.5 0 0 0 3.5 3.5L8.5 11M11 8.5l1.2-1.2a2.5 2.5 0 0 0-3.5-3.5L7.5 5" />
                  ) : (
                    <path d="M5 7.5L3.8 8.7a2.5 2.5 0 0 0 3.5 3.5L8.5 11M11 8.5l1.2-1.2a2.5 2.5 0 0 0-3.5-3.5L7.5 5" />
                  )}
                </svg>
              </button>
            </div>
            <Num
              label="Corner radius"
              slider
              value={radius}
              min={0}
              max={size / 2}
              step={0.25}
              onBegin={ed.checkpoint}
              onChange={setRadius}
            />
            {showCorners && (
              <div className="corners">
                <div className="corners-head">
                  <span className="tg-label">Each corner</span>
                  <span className="corners-actions">
                    {uneven && (
                      <button title="Give every corner the same radius" onClick={() => setRadius(radius)}>
                        Same
                      </button>
                    )}
                    <button
                      title="Wide corners need a bigger radius to look as rounded as sharp ones. This sets each corner so they all look evenly rounded."
                      disabled={radius <= 0}
                      onClick={evenOut}
                    >
                      Even look
                    </button>
                  </span>
                </div>
                <div className="corner-grid">
                  {cornerList.map(({ ci, ni, n }) => (
                    <Num
                      key={`${ci}:${ni}`}
                      label={arrowFor(n.x, n.y)}
                      value={n.r}
                      min={0}
                      step={0.25}
                      onBegin={ed.checkpoint}
                      onChange={(v) => setCorner(ci, ni, v)}
                    />
                  ))}
                </div>
              </div>
            )}
            <div className="hollow-row">
              <button title="Hollow each selected shape into a ring this wide that follows its outline (⌘Z undoes it)" disabled={!canHollow} onClick={runHollow}>
                <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{HOLLOW_GLYPH}</svg>
                Hollow
              </button>
              <Num label="Width" value={hollowWidth} min={0.25} step={0.25} onBegin={() => {}} onChange={(v) => setHollowW(Math.max(0.25, v))} />
            </div>
            {(hasOpen || canConnect) && (
              <div className="row">
                <button title="Join open ends into one path (J)" disabled={!canConnect} onClick={() => connectSelection(ed, sel, setSel)}>
                  <G d="M3 12C3 5 13 5 13 12" solid="M3 12m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M13 12m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0" />
                  Connect ends
                </button>
                {!canConnect && <span className="hint">Pick two open ends to join them.</span>}
              </div>
            )}
            {!sel.nodes.length && soft.length > 0 && (
              <div className="row">
                <button
                  title="Move and stretch slightly so the edges land on the ½ grid (⌘Z undoes it)"
                  onClick={() => {
                    const done = new Map(gridShapes(soft, variant.strokeWidth).map((s) => [s.id, s]))
                    ed.editShapes((all) => all.map((s) => done.get(s.id) ?? s))
                    say(`${soft.length === 1 ? 'Edges' : `${soft.length} shapes’ edges`} now on the ½ grid.`)
                  }}
                >
                  Snap to grid
                </button>
                <span className="hint">{soft.length === selected.length ? 'Edges' : 'Some edges'} fall between half pixels and will look soft.</span>
              </div>
            )}
            {selected.length === 1 && !live && !sel.nodes.length && <p className="hint">Shift-click another shape to merge or cut with it.</p>}
            {!sel.nodes.length && (
              <div className="row end">
                <button
                  className="quiet-danger"
                  title="Delete (⌫)"
                  onClick={() => {
                    ed.editShapes((all) => all.filter((s) => !sel.shapes.includes(s.id)))
                    setSel(EMPTY)
                  }}
                >
                  Delete {selected.length === 1 ? 'shape' : `${selected.length} shapes`}
                </button>
              </div>
            )}
          </Panel>

          {genShape && genSpec && (
            <Panel id="params" title={genSpec.label} icon={<ShapeThumb type={genShape.gen!.type} v={genShape.gen!.v} size={16} />} meta="Adjustable">
              {genSpec.params.map((q) => (
                <Num
                  key={q.key}
                  label={q.label}
                  slider
                  value={genShape.gen!.v[q.key]}
                  min={q.min}
                  max={q.max}
                  step={q.step}
                  onBegin={ed.checkpoint}
                  onChange={(v) => setParam(q.key, Math.min(q.max, Math.max(q.min, v)))}
                />
              ))}
              <p className="hint" title="Editing its points makes it a plain path.">Stays adjustable through moves, resizes and turns.</p>
            </Panel>
          )}

          <Panel id="transform" title="Transform">
            <Tools label="Rotate">
              {([-90, -15, 15, 90] as const).map((deg) => (
                <Tool key={deg} title={`Rotate ${Math.abs(deg)}° ${deg < 0 ? 'left' : 'right'}`} onClick={() => transform((sh) => rotateShapes(sh, pivotFor(sh), deg))}>
                  <G d={deg < 0 ? 'M3.5 8.5a4.5 4.5 0 1 0 1.4-3.3M3.4 2.4v3h3' : 'M12.5 8.5a4.5 4.5 0 1 1-1.4-3.3M12.6 2.4v3h-3'} />
                  <small>{Math.abs(deg)}</small>
                </Tool>
              ))}
            </Tools>
            {(turnedBy !== null || anyTurned) && (
              <div className="angle-row">
                {turnedBy !== null && (
                  <Num
                    label="Angle °"
                    value={turnedBy}
                    step={1}
                    onBegin={ed.checkpoint}
                    onChange={(v) => {
                      const delta = v - turnedBy
                      if (!delta) return
                      ed.editShapes((all) => {
                        const ids = new Set(sel.shapes)
                        const mine = all.filter((s) => ids.has(s.id))
                        const done = new Map(rotateShapes(mine, pivotFor(mine), delta).map((s) => [s.id, s]))
                        return all.map((s) => done.get(s.id) ?? s)
                      }, true)
                    }}
                  />
                )}
                {anyTurned && (
                  <button title="Turn back to how it was drawn, around the same point" onClick={straighten}>
                    Straighten
                  </button>
                )}
              </div>
            )}
            <div className="scale-row">
              <span className="tg-label">Scale</span>
              <div className="tg-row">
                {[50, 200].map((pct) => (
                  <Tool key={pct} title={`Scale to ${pct}%, keeping the shape's proportions, around its centre`} onClick={() => scaleBy(pct / 100)}>
                    <small>{pct}%</small>
                  </Tool>
                ))}
              </div>
              <label className="scale-pct" title="Type a percentage and press Enter: 80 shrinks to 80%, 125 grows by a quarter">
                <input
                  type="number"
                  inputMode="decimal"
                  placeholder="100"
                  min={1}
                  value={scalePct}
                  onChange={(e) => setScalePct(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && applyScale()}
                  onBlur={applyScale}
                />
                <span>%</span>
              </label>
            </div>
            <div className="tg-grid">
              <Tools label="Flip">
                <Tool title="Flip left to right" onClick={() => transform((sh, c) => flipShapes(sh, c, 'x'))}>
                  <G solid="M6.5 4L2 12h4.5z" d="M9.5 4L14 12H9.5zM8 1.5v13" />
                </Tool>
                <Tool title="Flip top to bottom" onClick={() => transform((sh, c) => flipShapes(sh, c, 'y'))}>
                  <G solid="M4 6.5h8L12 2z" d="M4 9.5h8V14zM1.5 8h13" />
                </Tool>
              </Tools>
              <Tools label="Slant · reshape">
                <Tool title="Slant the top to the left by 15°" onClick={() => transform((sh, c) => skewShapes(sh, c, -15))}>
                  <G d="M2 4h9l3 8H5z" />
                </Tool>
                <Tool title="Slant the top to the right by 15°" onClick={() => transform((sh, c) => skewShapes(sh, c, 15))}>
                  <G d="M5 4h9l-3 8H2z" />
                </Tool>
                <Tool
                  title="Diamond: move each corner to the middle of a side, so a rectangle becomes a rhombus filling the same box"
                  disabled={!diamondable}
                  onClick={() => transform((sh) => sh.map((s) => toDiamond(s) ?? s))}
                >
                  <G d="M8 1.5l6.5 6.5L8 14.5 1.5 8z" />
                </Tool>
              </Tools>
            </div>
            <p className="hint" title="Hold Alt while dragging for single degrees.">Drag the ○ above the selection to turn in 15° steps.</p>
          </Panel>

          <Panel id="symmetry" title="Symmetry" meta={sym.partOnly && sym.band ? 'Part' : !isMainMode(symMode) ? (symMode.kind === 'turn' ? `×${symMode.n}` : `${lineAngle(symMode.angle)}°`) : undefined} onToggle={sym.setOpen}>
            <div className="sym-head">
              <div className="seg-mini three" role="radiogroup" aria-label="Mirror direction">
                <button role="radio" aria-checked={symAxis === 'x'} className={symAxis === 'x' ? 'on' : ''} title="Mirror left and right" onClick={() => sym.setMode({ kind: 'mirror', angle: 90 })}>
                  <G d="M8 1.5v13" solid="M2 5h4v6H2z" /> Left ↔ right
                </button>
                <button role="radio" aria-checked={symAxis === 'y'} className={symAxis === 'y' ? 'on' : ''} title="Mirror top and bottom" onClick={() => sym.setMode({ kind: 'mirror', angle: 0 })}>
                  <G d="M1.5 8h13" solid="M5 2h6v4H5z" /> Top ↕ bottom
                </button>
                <button role="radio" aria-checked={!symAxis} className={!symAxis ? 'on' : ''} title="A mirror line at another angle, or turns around a centre" onClick={() => !symAxis || sym.setMode(sym.moreMode)}>
                  <G d="M3 13L13 3" /> More
                </button>
              </div>
            </div>
            {!symAxis && <SymPicker mode={symMode} setMode={sym.setMode} />}
            <div className={symMode.kind === 'turn' ? 'sym-keep one turn' : symAxis ? 'sym-keep' : 'sym-keep one'}>
              {symMode.kind === 'turn' ? (
                <button
                  title={`Keep the slice at the top and turn it into the other ${symMode.n - 1} places round the centre`}
                  onClick={() => makeSymmetric('low')}
                  onPointerEnter={() => sym.setPreview('low')}
                  onPointerLeave={() => sym.setPreview(null)}
                  onFocus={() => sym.setPreview('low')}
                  onBlur={() => sym.setPreview(null)}
                >
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d={`M8 8L${8 - 6 * Math.sin(Math.PI / symMode.n)} ${8 - 6 * Math.cos(Math.PI / symMode.n)}A6 6 0 0 1 ${8 + 6 * Math.sin(Math.PI / symMode.n)} ${8 - 6 * Math.cos(Math.PI / symMode.n)}z`} fill="currentColor" />
                    <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" />
                  </svg>
                  Repeat the top ×{symMode.n}
                </button>
              ) : (
                (['low', 'high'] as const).map((keep) => {
                  const names = sideNames(symMode.angle)
                  const from = keep === 'low' ? names.low : names.high
                  const to = keep === 'low' ? names.high : names.low
                  // The kept half solid, the half it replaces dashed: boxes for upright and
                  // level lines, a split circle turned to the line's angle otherwise.
                  const kept = symAxis === 'x' ? (keep === 'low' ? 'M2 3h5v10H2z' : 'M9 3h5v10H9z') : symAxis === 'y' ? (keep === 'low' ? 'M3 2h10v5H3z' : 'M3 9h10v5H3z') : keep === 'low' ? 'M7 2.5a5.5 5.5 0 0 0 0 11z' : 'M9 2.5a5.5 5.5 0 0 1 0 11z'
                  const lost = symAxis === 'x' ? (keep === 'low' ? 'M9 3h5v10H9z' : 'M2 3h5v10H2z') : symAxis === 'y' ? (keep === 'low' ? 'M3 9h10v5H3z' : 'M3 2h10v5H3z') : keep === 'low' ? 'M9 2.5a5.5 5.5 0 0 1 0 11z' : 'M7 2.5a5.5 5.5 0 0 0 0 11z'
                  return (
                    <button
                      key={keep}
                      title={`Keep the ${from} side and mirror it onto the ${to}, across the line on the canvas${sym.band ? ', only inside the shaded band' : ''}`}
                      onClick={() => makeSymmetric(keep)}
                      onPointerEnter={() => sym.setPreview(keep)}
                      onPointerLeave={() => sym.setPreview(null)}
                      onFocus={() => sym.setPreview(keep)}
                      onBlur={() => sym.setPreview(null)}
                    >
                      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                        <g transform={symAxis ? undefined : `rotate(${90 - lineAngle(symMode.angle)} 8 8)`}>
                          <path d={kept} fill="currentColor" />
                          <path d={lost} fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" />
                        </g>
                      </svg>
                      {from} → {to}
                    </button>
                  )
                })
              )}
            </div>
            {symAxis ? (
              <div className="sym-line">
                <Num
                  label={`Line at ${symAxis}`}
                  value={symAxis === 'x' ? sym.sym.x : sym.sym.y}
                  step={step || 0.25}
                  onBegin={() => {}}
                  onChange={(v) => sym.setPoint(symAxis === 'x' ? { x: v, y: sym.sym.y } : { x: sym.sym.x, y: v })}
                />
                <span className="angle-hint">{symHint}</span>
              </div>
            ) : (
              <>
                <div className="grid2">
                  <Num label={symMode.kind === 'turn' ? 'Centre x' : 'Through x'} value={sym.sym.x} step={step || 0.25} onBegin={() => {}} onChange={(v) => sym.setPoint({ x: v, y: sym.sym.y })} />
                  <Num label={symMode.kind === 'turn' ? 'Centre y' : 'Through y'} value={sym.sym.y} step={step || 0.25} onBegin={() => {}} onChange={(v) => sym.setPoint({ x: sym.sym.x, y: v })} />
                </div>
                <p className="hint">{symHint === 'set by you' ? 'Set by you.' : symHint === 'each shape’s middle' ? 'Each shape uses its own middle.' : `At the ${symHint}.`} {symMode.kind === 'turn' ? 'Drag the centre on the canvas to move it.' : 'Drag the line on the canvas to move it.'}</p>
              </>
            )}
            <label className="check" title="Moving a point, a curve handle or a side moves its match across the line (or round the centre) too. Switches to Edit points (A).">
              <input type="checkbox" checked={sym.mirrorOn} onChange={(e) => sym.setMirrorOn(e.target.checked)} />
              <span>Mirror point edits as I drag</span>
            </label>
            <label className="check" title="Show the line or centre on the canvas, where it can be dragged. It also shows while you point at a button above.">
              <input type="checkbox" checked={sym.showLine} onChange={(e) => sym.setShowLine(e.target.checked)} />
              <span>Show {symMode.kind === 'turn' ? 'centre' : 'line'} on canvas</span>
            </label>
            <label
              className={symAxis ? 'check' : 'check off'}
              title={symAxis ? `Mirror only a stretch of the shape, e.g. just its ${symAxis === 'x' ? 'top' : 'left side'}. Drag the band's edges on the canvas.` : 'Only part works with Left ↔ right and Top ↕ bottom.'}
            >
              <input type="checkbox" disabled={!symAxis} checked={sym.partOnly && !!symAxis} onChange={(e) => sym.setPartOnly(e.target.checked)} />
              <span>Only part of the shape</span>
            </label>
            {sym.band && symAxis && (
              <div className="grid2">
                <Num label={`From ${symAxis === 'x' ? 'y' : 'x'}`} value={sym.band[0]} step={step || 0.25} onBegin={() => {}} onChange={(v) => sym.setBand([v, sym.band![1]])} />
                <Num label={`To ${symAxis === 'x' ? 'y' : 'x'}`} value={sym.band[1]} step={step || 0.25} onBegin={() => {}} onChange={(v) => sym.setBand([sym.band![0], v])} />
              </div>
            )}
            <div className="row">
              <button title={symMode.kind === 'turn' ? `Add ${symMode.n - 1} turned copies round the centre and leave the original as it is. Then Merge them.` : 'Add a mirrored copy across the line and leave the original as it is. Then Merge, or Cut out with it.'} onClick={mirrorCopy}>
                <G d="M8 1.5v13" solid="M2 5h4v6H2z" />
                {symMode.kind === 'turn' ? 'Turned copies' : 'Mirrored copy'}
              </button>
            </div>
          </Panel>

          {(selected.length >= 2 || live) && (
          <Panel id="combine" title="Combine" meta={live ? 'Live' : undefined}>
            {live && (
              <div className="live-card">
                <div className="live-head">
                  <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">
                    {isGapCut ? GAP_GLYPH : isDrawnMerge ? DRAWN_GLYPH : (COMBINE_OPS.find((o) => o.op === live.bool!.op)?.glyph ?? BRIDGE_GLYPH)}
                  </svg>
                  <b>{liveLabel(live.bool!)}</b>
                  <span className="live-chip">live · {live.bool!.children.length} pieces</span>
                </div>
                {isGapCut && (
                  <Num label="Gap" slider value={live.bool!.gap!} min={0.25} max={Math.max(3, size / 8)} step={0.25} onBegin={ed.checkpoint} onChange={setGap} />
                )}
                <div className="live-actions">
                  <button className="primary" title="Move or reshape the pieces (or double-click the shape)" onClick={() => onEnterGroup(live.id)}>
                    Edit pieces
                  </button>
                  <button title="Keep only the result as a plain path, so its points can be edited" onClick={() => ed.editShapes((all) => all.map((s) => (s.id === live.id ? flatten(s) : s)))}>
                    Flatten
                  </button>
                </div>
                {live.bool!.op === 'subtract' && live.bool!.children.length === 2 && (
                  <button
                    className="live-swap"
                    title="Swap which shape is cut and which does the cutting"
                    onClick={() => {
                      const [a, b] = live.bool!.children
                      // Keep the result's paint: it belongs to the shape you see, not to either piece.
                      ed.editShapes((all) =>
                        all.flatMap((s) => (s.id === live.id ? relive(s, [b, a]).map((x) => ({ ...x, fill: s.fill, stroke: s.stroke })) : [s])),
                      )
                    }}
                  >
                    Cut the other way
                  </button>
                )}
              </div>
            )}
            {live && (
              <div className="tg live-switch">
                <span className="tg-label">Change this one to</span>
                <div className="tg-row">
                  {COMBINE_OPS.map(({ op, label, glyph }) => (
                    <Tool key={op} title={label} on={live.bool!.op === op && !(op === 'subtract' && (isLineCut || isGapCut)) && !(op === 'unite' && isDrawnMerge)} onClick={() => setOp(op)}>
                      <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{glyph}</svg>
                    </Tool>
                  ))}
                  <Tool title="Merge as drawn" on={isDrawnMerge} onClick={() => setOp('unite', strokeW)}>
                    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{DRAWN_GLYPH}</svg>
                  </Tool>
                  <Tool title="Cut line" on={isLineCut} disabled={live.bool!.children.length < 2} onClick={() => setOp('subtract', strokeW)}>
                    <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{CUT_LINE_GLYPH}</svg>
                  </Tool>
                  <Tool title="Cut with gap" on={isGapCut} disabled={live.bool!.children.length < 2} onClick={() => setOp('subtract', 0, strokeW)}>
                    <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{GAP_GLYPH}</svg>
                  </Tool>
                  <Tool title="Bridge" on={live.bool!.op === 'bridge'} disabled={live.bool!.children.length !== 2} onClick={() => setOp('bridge')}>
                    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{BRIDGE_GLYPH}</svg>
                  </Tool>
                </div>
              </div>
            )}
            {/* Combining always needs two or more shapes. With one combined shape selected these
                stay off, so a missed Shift-click can't quietly change the shape you have. */}
            <div className="combine">
              {COMBINE_OPS.map(({ op, label, title, glyph }) => (
                <button key={op} title={title} disabled={!canCombine} onClick={() => runCombine(op)}>
                  <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{glyph}</svg>
                  {label}
                </button>
              ))}
              <button
                title="Cut the top shape out of the bottom one with a gap of clear space round it, and keep the top shape in the hole: a badge or knockout. The gap starts at one stroke width and can be changed."
                disabled={!canCombine}
                onClick={() => runCombine('gap')}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{GAP_GLYPH}</svg>
                Cut with gap
              </button>
              <button
                title="Cut along the top shapes' outlines, one stroke wide, instead of their whole area: a circle outline cuts a ring, not a hole"
                disabled={!canCombine}
                onClick={() => runCombine('cutline')}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{CUT_LINE_GLYPH}</svg>
                Cut line
              </button>
              <button
                title="Merge exactly what you see: strokes become solid ink first, so outlines stay outlines and shapes inside them stay visible. The result is filled, with no stroke."
                disabled={selected.length < 2}
                onClick={() => runCombine('drawn')}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{DRAWN_GLYPH}</svg>
                Merge as drawn
              </button>
              <button
                title="Join two shapes with straight sides, like a neck between a head and shoulders. Then use Edit points and drag a side to curve it."
                disabled={!canCombine || selected.length !== 2}
                onClick={() => runCombine('bridge')}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{BRIDGE_GLYPH}</svg>
                Bridge
              </button>
            </div>
            <p className="hint">
              {hasOpen
                ? 'Open lines only merge as drawn. Join their ends with Connect, or turn on Fill.'
                : live && selected.length < 2
                  ? 'Shift-click another shape to combine it with this result.'
                  : 'Hover a button to see what it does.'}
            </p>
            {strokeHidesCuts && (
              <p className="hint warn" title={`A notch cut into the edge is part of the outside, so the stroke narrows it by ${fmtN(strokeW)}. To cut through the stroke too, use Outline stroke first.`}>
                The stroke narrows notches cut into the edge. Use Outline stroke first to cut through it.
              </p>
            )}
          </Panel>
          )}

          <Panel id="arrange" title="Align">
            <div className="tg-grid">
              <Tools label={toCanvas ? 'To canvas' : 'To each other'}>
                {ALIGNS.map((a) => (
                  <Tool key={a.how} title={toCanvas ? `${a.label} on the canvas` : a.label} onClick={() => align(a.how)}>
                    <G d={a.line} solid={a.bars} />
                  </Tool>
                ))}
              </Tools>
            </div>
          </Panel>

          {!sel.nodes.length && <MatchPanel ed={ed} selected={selected} step={step} setSel={setSel} />}
        </>
      ) : null}

      <AskPanel ed={ed} sel={sel} setSel={setSel} say={say} />
      {!sel.shapes.length && <VersionsPanel ed={ed} say={say} />}
      {!sel.shapes.length && <StyleFitPanel ed={ed} say={say} />}

      <Panel id="size" title={`${size} px`} meta={isSource ? 'Main drawing' : follows ? `Copies ${icon.source} px` : 'Own drawing'}>
        <Num
          label="Stroke width"
          slider
          value={variant.strokeWidth}
          min={0.25}
          max={Math.max(4, size / 8)}
          step={0.25}
          onBegin={ed.checkpoint}
          onChange={(v) => ed.setStroke(v, true)}
        />
        {isSource ? (
          <>
            <p className="status">The main drawing. Other sizes copy it until you edit them.</p>
            {sizesOf(icon)
              .filter((sz) => sz !== icon.source && icon.variants[sz].shapes)
              .map((sz) => (
                <div key={sz} className="own">
                  <span>
                    <b>{sz} px</b> has its own drawing, so changes here don't reach it.
                  </span>
                  <span className="own-actions">
                    <button title={`Make ${sz} px copy this drawing again`} onClick={() => ed.followSource(sz)}>
                      Copy this to {sz}
                    </button>
                    <button title={`Use the ${sz} px drawing here instead`} onClick={() => ed.copyFrom(sz)}>
                      Use {sz} here
                    </button>
                  </span>
                </div>
              ))}
          </>
        ) : follows ? (
          <p className="status">
            Copies the {icon.source} px drawing, and its stroke in proportion. Editing here gives this size its own drawing; the {icon.source} px won't change.
          </p>
        ) : (
          <div className="own">
            <span>Own drawing. Changes to the {icon.source} px don't reach it.</span>
            <span className="own-actions">
              <button onClick={() => ed.followSource()}>Copy {icon.source} px again</button>
            </span>
          </div>
        )}
      </Panel>

      {shapes.length > 0 && (
        <Panel id="layers" title="Layers" meta={[hiddenCount && `${hiddenCount} hidden`, `${shapes.length}`].filter(Boolean).join(' · ')}>
          <ul className="layers" aria-label="Shapes, front to back">
            {[...shapes].reverse().map((s) => {
              const on = sel.shapes.includes(s.id)
              const touchable = !s.hidden && !s.locked
              return (
                <li key={s.id} className={['layer', on && 'on', s.hidden && 'is-hidden', s.locked && 'is-locked'].filter(Boolean).join(' ')}>
                  <button
                    className="layer-pick"
                    disabled={!touchable}
                    title={touchable ? 'Select (Shift-click to add)' : s.hidden ? 'Hidden: show it to select it' : 'Locked: unlock it to select it'}
                    onClick={(e) =>
                      setSel({
                        shapes: e.shiftKey ? (on ? sel.shapes.filter((id) => id !== s.id) : [...sel.shapes, s.id]) : [s.id],
                        nodes: [],
                      })
                    }
                  >
                    <svg viewBox={`0 0 ${size} ${size}`} width="20" height="20" aria-hidden="true">
                      <path d={shapeD(s)} fill={s.fill ? 'currentColor' : 'none'} stroke={s.stroke ? 'currentColor' : 'none'} strokeWidth={variant.strokeWidth} fillRule="evenodd" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>{layerName(s)}</span>
                  </button>
                  <button className="layer-flag" aria-pressed={!!s.hidden} title={s.hidden ? 'Show' : 'Hide while you work (still exports)'} onClick={() => setFlag('hidden', [s.id], !s.hidden)}>
                    <EyeGlyph open={!s.hidden} />
                  </button>
                  <button className="layer-flag" aria-pressed={!!s.locked} title={s.locked ? 'Unlock' : 'Lock so it can’t be selected or moved'} onClick={() => setFlag('locked', [s.id], !s.locked)}>
                    <LockGlyph open={!s.locked} />
                  </button>
                </li>
              )
            })}
          </ul>
          {hiddenCount > 0 && (
            <div className="row">
              <button onClick={() => setFlag('hidden', shapes.filter((s) => s.hidden).map((s) => s.id), false)}>Show all</button>
              <span className="hint">Hidden shapes still export and show in Preview.</span>
            </div>
          )}
        </Panel>
      )}
    </aside>
  )
}
