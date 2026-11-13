import { useRef, useState, type ReactNode } from 'react'
import { Panel } from './Panel'
import { mirrorHalf, flatten, liveLabel, makeLive, outlineStroke, relive, type BooleanOp, type LiveOp } from './boolean'
import { EMPTY, parseKey, type Selection } from './Canvas'
import { mirrorLine, shapeD, symmetrize, type MirrorAxis } from './geometry'
import { alignShapes, boundsOf, cornerAngles, evenRadii, flipShapes, pivotFor, pivotOf, openAt, removeSides, joinEnds, mapPoints, rotateShapes, skewShapes, snapShapes, toDiamond, type Align, type EndRef } from './geometry'
import { sizesOf, type Shape } from './model'
import { regenerate, scaleTurned, SPECS, turnedFrame } from './shapes'
import { MatchPanel } from './MatchPanel'
import { classify } from './guideRules'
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
  const [draft, setDraft] = useState<string | null>(null)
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
  return (
    <div className={slider ? 'num num-wide' : 'num'}>
      <label>
        <span>{label}</span>
        <input
          type="number"
          value={draft ?? shown}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            setDraft(e.target.value)
            apply(e.target.value)
          }}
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

type Props = {
  ed: Editor
  sel: Selection
  setSel: (s: Selection) => void
  step: number
  say: (m: string) => void
  onSelectAll: () => void
  onEnterGroup: (id: string) => void
}

export function Inspector({ ed, sel, setSel, step, say, onSelectAll, onEnterGroup }: Props) {
  const { size, shapes, icon, variant } = ed
  const selected = shapes.filter((s) => sel.shapes.includes(s.id))
  const box = boundsOf(selected)
  const isSource = size === icon.source
  const follows = variant.shapes === null

  // Make symmetric: which way the halves face, and where the mirror line sits. The line is
  // guessed for the selection, and a typed-in position holds until the selection changes.
  const [symAxis, setSymAxis] = useState<MirrorAxis>('x')
  const [lineTyped, setLineTyped] = useState<{ key: string; v: number } | null>(null)
  const selKey = `${symAxis}|${sel.shapes.join(',')}`
  const guessed = selected.length ? mirrorLine(selected[0], symAxis, size) : size / 2
  const symLine = lineTyped?.key === selKey ? lineTyped.v : guessed
  const makeSymmetric = (keep: 'low' | 'high') =>
    ed.editShapes((all) =>
      all.map((x) => {
        if (!sel.shapes.includes(x.id)) return x
        const at = selected.length === 1 ? symLine : mirrorLine(x, symAxis, size)
        return mirrorHalf(x, symAxis, at, keep) ?? symmetrize(x, symAxis, 0.5, keep, at)
      }),
    )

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
    if (tf && (key === 'w' || key === 'h')) {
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
  const setOp = (op: LiveOp, line = 0) => {
    if (!live) return
    if (op === 'bridge' && live.bool!.children.length !== 2) return say('Bridge needs exactly two pieces.')
    ed.editShapes((all) => all.flatMap((s) => (s.id === live.id ? relive(s, s.bool!.children, op, line) : [s])))
  }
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

  const runCombine = (op: BooleanOp | 'bridge' | 'cutline' | 'drawn') => {
    if (op === 'bridge' && selected.length !== 2) return say('Select exactly two shapes to bridge.')
    const made =
      op === 'cutline'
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
  /** Lock the selection: it can't be clicked, drag-selected or moved until unlocked. */
  const lock = () => setFlag('locked', sel.shapes, true)
  /** Hide the selection from the canvas while you work on something else. */
  const hide = () => setFlag('hidden', sel.shapes, true)
  const hiddenCount = shapes.filter((s) => s.hidden).length

  const reorder = (dir: 1 | -1) =>
    ed.editShapes((all) => {
      const next = [...all]
      const order = dir === 1 ? [...next.keys()].reverse() : [...next.keys()]
      for (const i of order) {
        const j = i + dir
        if (sel.shapes.includes(next[i].id) && next[j] && !sel.shapes.includes(next[j].id)) {
          ;[next[i], next[j]] = [next[j], next[i]]
        }
      }
      return next
    })

  return (
    <aside className="inspector" aria-label="Properties">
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
        <div className="row">
          <button title="Select every shape (⌘A), then drag inside the box to move them" onClick={onSelectAll} disabled={!shapes.length}>
            Select all
          </button>
          <button
            title={`Move every point onto the ${step || 0.25} px grid`}
            // Locked shapes stay exactly where they are.
            onClick={() => ed.editShapes((all) => all.map((s) => (s.locked || s.hidden ? s : snapShapes([s], step || 0.25)[0])))}
            disabled={!shapes.length}
          >
            Snap to grid
          </button>
        </div>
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
          <Panel id="shape" title={sel.nodes.length ? `${sel.nodes.length} ${sel.nodes.length === 1 ? 'point' : 'points'}` : selected.length === 1 ? 'Shape' : `${selected.length} shapes`}>
            <div className="paint-row">
            <Tools label="Paint">
              <Tool title="Draw the outline" on={selected.every((s) => s.stroke)} onClick={() => setPaint('stroke', !selected.every((s) => s.stroke))}>
                <G d="M3 3h10v10H3z" />
                Stroke
              </Tool>
              <Tool title="Fill the inside" on={selected.every((s) => s.fill)} onClick={() => setPaint('fill', !selected.every((s) => s.fill))}>
                <G d="M3 3h10v10H3z" fill />
                Fill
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
            <div className="grid2">
              {(['x', 'y', 'w', 'h'] as const).map((k) => (
                <Num key={k} label={k.toUpperCase()} value={shown![k]} step={step || 0.25} onBegin={ed.checkpoint} onChange={(v) => setBox(k, v)} />
              ))}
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
              <p className="hint">Stays adjustable through moves, resizes and rotation. Editing its points makes it a plain path.</p>
            </Panel>
          )}

          <Panel id="transform" title="Transform">
            <div className="tg-grid">
              <Tools label="Rotate">
                {([-90, -15, 15, 90] as const).map((deg) => (
                  <Tool key={deg} title={`Rotate ${Math.abs(deg)}° ${deg < 0 ? 'left' : 'right'}`} onClick={() => transform((sh) => rotateShapes(sh, pivotFor(sh), deg))}>
                    <G d={deg < 0 ? 'M3.5 8.5a4.5 4.5 0 1 0 1.4-3.3M3.4 2.4v3h3' : 'M12.5 8.5a4.5 4.5 0 1 1-1.4-3.3M12.6 2.4v3h-3'} />
                    <small>{Math.abs(deg)}</small>
                  </Tool>
                ))}
              </Tools>
              <Tools label="Flip">
                <Tool title="Flip left to right" onClick={() => transform((sh, c) => flipShapes(sh, c, 'x'))}>
                  <G solid="M6.5 4L2 12h4.5z" d="M9.5 4L14 12H9.5zM8 1.5v13" />
                </Tool>
                <Tool title="Flip top to bottom" onClick={() => transform((sh, c) => flipShapes(sh, c, 'y'))}>
                  <G solid="M4 6.5h8L12 2z" d="M4 9.5h8V14zM1.5 8h13" />
                </Tool>
              </Tools>
              <Tools label="Slant">
                <Tool title="Slant the top to the left by 15°" onClick={() => transform((sh, c) => skewShapes(sh, c, -15))}>
                  <G d="M2 4h9l3 8H5z" />
                </Tool>
                <Tool title="Slant the top to the right by 15°" onClick={() => transform((sh, c) => skewShapes(sh, c, 15))}>
                  <G d="M5 4h9l-3 8H2z" />
                </Tool>
              </Tools>
              <Tools label="Reshape">
                <Tool
                  title="Move each corner to the middle of a side, so a rectangle becomes a rhombus filling the same box"
                  disabled={!diamondable}
                  onClick={() => transform((sh) => sh.map((s) => toDiamond(s) ?? s))}
                >
                  <G d="M8 1.5l6.5 6.5L8 14.5 1.5 8z" />
                  Diamond
                </Tool>
              </Tools>
            </div>
            <div className="sym">
              <div className="sym-head">
                <span className="tg-label">Make symmetric</span>
                <div className="tg-row">
                  <Tool title="Mirror left and right" on={symAxis === 'x'} onClick={() => setSymAxis('x')}>
                    <G d="M8 1.5v13" />↔
                  </Tool>
                  <Tool title="Mirror top and bottom" on={symAxis === 'y'} onClick={() => setSymAxis('y')}>
                    <G d="M1.5 8h13" />↕
                  </Tool>
                </div>
              </div>
              <div className="sym-keep">
                {(['low', 'high'] as const).map((keep) => {
                  const from = symAxis === 'x' ? (keep === 'low' ? 'left' : 'right') : keep === 'low' ? 'top' : 'bottom'
                  const to = symAxis === 'x' ? (keep === 'low' ? 'right' : 'left') : keep === 'low' ? 'bottom' : 'top'
                  // The kept half solid, the half it replaces dashed.
                  const kept = symAxis === 'x' ? (keep === 'low' ? 'M2 3h5v10H2z' : 'M9 3h5v10H9z') : keep === 'low' ? 'M3 2h10v5H3z' : 'M3 9h10v5H3z'
                  const lost = symAxis === 'x' ? (keep === 'low' ? 'M9 3h5v10H9z' : 'M2 3h5v10H2z') : keep === 'low' ? 'M3 9h10v5H3z' : 'M3 2h10v5H3z'
                  return (
                    <button key={keep} title={`Keep the ${from} half and mirror it onto the ${to}, across the line below`} onClick={() => makeSymmetric(keep)}>
                      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                        <path d={kept} fill="currentColor" />
                        <path d={lost} fill="none" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" />
                      </svg>
                      Copy {from} → {to}
                    </button>
                  )
                })}
              </div>
              <div className="sym-line">
                <Num
                  label={`Mirror line at ${symAxis === 'x' ? 'x' : 'y'}`}
                  value={symLine}
                  step={step || 0.25}
                  onBegin={() => {}}
                  onChange={(v) => setLineTyped({ key: selKey, v })}
                />
                <span className="angle-hint">{symLine === size / 2 ? 'canvas middle' : 'shape middle'}</span>
              </div>
            </div>
            {turnedBy !== null && (
              <div className="angle-row">
                <Num
                  label="Angle"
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
                <span className="angle-hint">° · ↑↓ nudge 1°</span>
              </div>
            )}
            {anyTurned && (
              <div className="turned">
                <span>{turnedBy !== null ? `Turned ${Math.round(turnedBy * 10) / 10}°` : 'Turned by different amounts'}</span>
                <button title="Turn back to how it was drawn, around the same point" onClick={straighten}>
                  Straighten
                </button>
              </div>
            )}
            <p className="hint">Drag the ○ above the selection to turn in 15° steps, or hold Alt for single degrees.</p>
          </Panel>

          <Panel id="combine" title="Combine" meta={live ? 'Live' : undefined}>
            {live && (
              <div className="live-card">
                <div className="live-head">
                  <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">
                    {isDrawnMerge ? DRAWN_GLYPH : (COMBINE_OPS.find((o) => o.op === live.bool!.op)?.glyph ?? BRIDGE_GLYPH)}
                  </svg>
                  <b>{liveLabel(live.bool!)}</b>
                  <span className="live-chip">live · {live.bool!.children.length} pieces</span>
                </div>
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
                    <Tool key={op} title={label} on={live.bool!.op === op && !(op === 'subtract' && isLineCut) && !(op === 'unite' && isDrawnMerge)} onClick={() => setOp(op)}>
                      <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{glyph}</svg>
                    </Tool>
                  ))}
                  <Tool title="Merge as drawn" on={isDrawnMerge} onClick={() => setOp('unite', strokeW)}>
                    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{DRAWN_GLYPH}</svg>
                  </Tool>
                  <Tool title="Cut line" on={isLineCut} disabled={live.bool!.children.length < 2} onClick={() => setOp('subtract', strokeW)}>
                    <svg viewBox="0 0 16 16" width="16" height="16" fillRule="evenodd" aria-hidden="true">{CUT_LINE_GLYPH}</svg>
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
                title="Merge exactly what you see: strokes become solid ink first, so outlines stay outlines and shapes inside them stay visible. The result is filled, with no stroke."
                disabled={selected.length < 2}
                onClick={() => runCombine('drawn')}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">{DRAWN_GLYPH}</svg>
                Merge as drawn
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
                ? 'Open lines can only be merged as drawn. For the rest, join their ends with Connect, or turn on Fill.'
                : selected.length < 2
                  ? 'Shift-click another shape to merge with it or cut with it.'
                  : 'Hover a button to see what it does. Merge as drawn keeps exactly what you see.'}
            </p>
            {strokeHidesCuts && (
              <p className="hint warn">
                Holes cut fully inside keep their size: a filled shape's stroke only runs round its outside. A notch cut into the edge is part of the outside,
                so the stroke narrows it by {fmtN(strokeW)}. To cut through the stroke too, use Outline stroke (under Paint) on the shape first, then cut.
              </p>
            )}
          </Panel>

          <Panel id="arrange" title="Arrange">
            <div className="tg-grid">
              <Tools label={toCanvas ? 'Align to canvas' : 'Align'}>
                {ALIGNS.map((a) => (
                  <Tool key={a.how} title={toCanvas ? `${a.label} on the canvas` : a.label} onClick={() => align(a.how)}>
                    <G d={a.line} solid={a.bars} />
                  </Tool>
                ))}
              </Tools>
              <Tools label="Order">
                <Tool title="Bring forward" onClick={() => reorder(1)}>
                  <G d="M2 2h8v8H2z" solid="M6 6h8v8H6z" />
                </Tool>
                <Tool title="Send backward" onClick={() => reorder(-1)}>
                  <G solid="M2 2h8v8H2z" d="M6 6h8v8H6z" cover />
                </Tool>
              </Tools>
              <Tools label="Path">
                <Tool title="Join open ends into one path (J)" disabled={!canConnect} onClick={() => connectSelection(ed, sel, setSel)}>
                  <G d="M3 12C3 5 13 5 13 12" solid="M3 12m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0M13 12m-1.5 0a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0" />
                  Connect
                </Tool>
              </Tools>
              <Tools label="Hide · lock">
                <Tool title="Hide it from the canvas while you work on something else. It still exports. Show it again from Layers." onClick={hide}>
                  <EyeGlyph open={false} />
                </Tool>
                <Tool title="Lock: it stays visible but can't be clicked, drag-selected or moved. Unlock it from Layers." onClick={lock}>
                  <LockGlyph open={false} />
                </Tool>
              </Tools>
              <Tools label="Remove">
                <Tool
                  title="Delete (⌫)"
                  danger
                  onClick={() => {
                    ed.editShapes((all) => all.filter((s) => !sel.shapes.includes(s.id)))
                    setSel(EMPTY)
                  }}
                >
                  <G d="M2.5 4.5h11M6.5 4.5V2.5h3v2M4 4.5l.7 9.5h6.6l.7-9.5" />
                </Tool>
              </Tools>
            </div>
          </Panel>

          {!sel.nodes.length && <MatchPanel ed={ed} selected={selected} step={step} setSel={setSel} />}
        </>
      ) : (
        <section className="panel empty-sel">
          <p className="status">Select a shape to set its corners or change its size. Shift-click or drag around several to merge or cut them. In Edit points (A), click a side to select it and ⌫ to remove it.</p>
        </section>
      )}
    </aside>
  )
}
