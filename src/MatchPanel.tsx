import type { Selection } from './Canvas'
import { alignShapes, boundsOf, mapPoints, shapeD, type Box } from './geometry'
import { useState } from 'react'
import { Panel } from './Panel'
import { besideOptions, classify, keylineBox, KEYLINES, matchesFor, onGrid, type Keyline, type Side } from './guideRules'
import type { Shape } from './model'
import type { Editor } from './store'

const fmt = (n: number) => String(Math.round(n * 1000) / 1000)

/** "0.125 too far left" reads better than "off by −0.125". */
function offCentre(dx: number, dy: number): string {
  const parts = [
    Math.abs(dx) > 1e-3 && `${fmt(Math.abs(dx))} too far ${dx > 0 ? 'left' : 'right'}`,
    Math.abs(dy) > 1e-3 && `${fmt(Math.abs(dy))} too ${dy > 0 ? 'high' : 'low'}`,
  ].filter(Boolean)
  return `Off centre: ${parts.join(' and ')}.`
}

function KeylineThumb({ k }: { k: Keyline }) {
  return (
    <svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true">
      <path d={shapeD(k.make(keylineBox(k, 16)))} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  )
}

type Props = { ed: Editor; selected: Shape[]; step: number; setSel: (s: Selection) => void }

/**
 * The guide, in context: what the selection looks as big as and what to draw next to it,
 * or how two selected shapes fit together, with one-click fixes.
 */
export function MatchPanel({ ed, selected, step, setSel }: Props) {
  if (selected.length === 1) return <MatchOne ed={ed} s={selected[0]} step={step} setSel={setSel} />
  if (selected.length === 2) return <Together ed={ed} pair={selected as [Shape, Shape]} step={step} />
  return null
}

const SIDES: { side: Side; label: string; d: string }[] = [
  { side: 'left', label: 'Left of it', d: 'M10 3.5L5.5 8l4.5 4.5' },
  { side: 'right', label: 'Right of it', d: 'M6 3.5L10.5 8 6 12.5' },
  { side: 'above', label: 'Above it', d: 'M3.5 10L8 5.5l4.5 4.5' },
  { side: 'below', label: 'Below it', d: 'M3.5 6L8 10.5 12.5 6' },
]

/**
 * Add a shape beside the selection at a size that lines up with it: pick the shape, the
 * side and the gap, then one of the sizes whose centring offset lands on the grid.
 */
function MatchOne({ ed, s, step, setSel }: { ed: Editor; s: Shape; step: number; setSel: (s: Selection) => void }) {
  const [kind, setKind] = useState('square')
  const [side, setSide] = useState<Side>('right')
  const [gapIx, setGapIx] = useState(0)
  const m = matchesFor(s, ed.size)
  const b = boundsOf([s])
  if (!m || !b) return null

  const stroke = ed.variant.strokeWidth
  const grid = step || 0.25
  const gaps = [stroke, stroke + 0.5, stroke + 1]
  const k = KEYLINES.find((x) => x.id === kind)!
  const across = side === 'left' || side === 'right'
  const options = besideOptions(s, ed.size, k, side, { grid, inkGap: gaps[gapIx], stroke })
  const name = m.kind ? m.kind.label.toLowerCase() : 'shape'

  const add = (o: { x: number; y: number; w: number; h: number }) => {
    const made = k.make(o)
    ed.editShapes((all) => [...all, made])
    setSel({ shapes: [made.id], nodes: [] })
  }

  return (
    <Panel id="beside" title="Add beside">
      <p className="match-line">
        This {name} is{' '}
        <b>
          {fmt(b.w)} × {fmt(b.h)}
        </b>{' '}
        and looks as big as a {fmt(m.looksLike[0])} square.
      </p>

      <div className="beside">
        <div className="tg">
          <span className="tg-label">Shape</span>
          <div className="kind-grid" role="radiogroup" aria-label="Shape to add">
            {KEYLINES.map((x) => (
              <button
                key={x.id}
                role="radio"
                aria-checked={x.id === kind}
                className={x.id === kind ? 'kind on' : 'kind'}
                title={x.label}
                onClick={() => setKind(x.id)}
              >
                <KeylineThumb k={x} />
              </button>
            ))}
          </div>
        </div>
        <div className="tg-grid">
          <div className="tg" role="radiogroup" aria-label="Side">
            <span className="tg-label">Side</span>
            <div className="tg-row">
              {SIDES.map((x) => (
                <button key={x.side} role="radio" aria-checked={x.side === side} className={x.side === side ? 'tg-btn on' : 'tg-btn'} title={x.label} onClick={() => setSide(x.side)}>
                  <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                    <path d={x.d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              ))}
            </div>
          </div>
          <div className="tg" role="radiogroup" aria-label="Gap">
            <span className="tg-label">Gap (ink)</span>
            <div className="tg-row">
              {gaps.map((g, i) => (
                <button key={g} role="radio" aria-checked={i === gapIx} className={i === gapIx ? 'tg-btn on' : 'tg-btn'} title={`${fmt(g)} clear between them: ${fmt(g + stroke)} path to path`} onClick={() => setGapIx(i)}>
                  <small>{fmt(g)}</small>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="tg">
          <span className="tg-label">
            {k.label} sizes that line up with its {across ? 'middle' : 'centre'}
          </span>
          <div className="sizes">
            {options.map((o) => (
              <button
                key={`${o.w}x${o.h}`}
                className={o.tags.length ? 'size-opt tagged' : 'size-opt'}
                disabled={!o.fits}
                title={o.fits ? `Add a ${fmt(o.w)} × ${fmt(o.h)} ${k.label.toLowerCase()} at x ${fmt(o.x)}, y ${fmt(o.y)}` : 'Runs past the edge of the canvas on this side'}
                onClick={() => add(o)}
              >
                <b>
                  {fmt(o.w)} × {fmt(o.h)}
                </b>
                {o.tags.length > 0 && <small>{o.tags.join(' · ')}</small>}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="hint">
        Each size is {fmt(grid * 2)} smaller than the last, so centring it on the {name} lands on the {fmt(grid)} grid. Click one to place it.
      </p>
    </Panel>
  )
}

function Together({ ed, pair, step }: { ed: Editor; pair: [Shape, Shape]; step: number }) {
  const stroke = ed.variant.strokeWidth
  const grid = step || 0.25
  const [ba, bb] = pair.map((s) => boundsOf([s])!)
  if (!ba || !bb) return null
  const inside = (i: Box, o: Box) => i.x >= o.x - 1e-6 && i.y >= o.y - 1e-6 && i.x + i.w <= o.x + o.w + 1e-6 && i.y + i.h <= o.y + o.h + 1e-6
  const nested = inside(bb, ba) ? ([pair[0], ba, pair[1], bb] as const) : inside(ba, bb) ? ([pair[1], bb, pair[0], ba] as const) : null

  const replace = (s: Shape) => ed.editShapes((all) => all.map((x) => (x.id === s.id ? s : x)))
  const ok = (good: boolean) => <span className={good ? 'mark ok' : 'mark warn'}>{good ? '✓' : '!'}</span>

  if (nested) {
    const [outer, ob, inner, ib] = nested
    const l = ib.x - ob.x
    const r = ob.x + ob.w - (ib.x + ib.w)
    const t = ib.y - ob.y
    const btm = ob.y + ob.h - (ib.y + ib.h)
    const centred = Math.abs(l - r) < 1e-3 && Math.abs(t - btm) < 1e-3
    const gridded = onGrid(ib.x, grid) && onGrid(ib.y, grid)
    const inset = Math.min(l, r, t, btm)
    const gap = inset - stroke
    const centre = () => replace(alignShapes(alignShapes([inner], 'center', ob), 'middle', ob)[0])

    // The nearest inner size whose half-difference with the outer lands on the grid.
    const fit = (o: number, i: number) => o - Math.max(1, Math.round((o - i) / (2 * grid))) * 2 * grid
    const fitToGrid = () => {
      const w = fit(ob.w, ib.w)
      const h = fit(ob.h, ib.h)
      const cx = ib.x + ib.w / 2
      const cy = ib.y + ib.h / 2
      const resized = mapPoints(inner, (p) => ({ x: cx + ((p.x - cx) * w) / ib.w, y: cy + ((p.y - cy) * h) / ib.h }))
      replace(alignShapes(alignShapes([resized], 'center', ob), 'middle', ob)[0])
    }

    const rectish = (s: Shape) => ['square', 'tall', 'wide'].includes(classify(s)?.k.id ?? '')
    const radius = (s: Shape) => Math.max(0, ...s.contours.flatMap((c) => c.nodes.map((n) => n.r)))
    const R = radius(outer)
    const want = Math.max(0, Math.round((R - inset) * 100) / 100)
    const showCorners = rectish(outer) && rectish(inner) && R > 0 && Math.abs(radius(inner) - want) > 0.01
    const matchCorners = () =>
      replace({ ...inner, contours: inner.contours.map((c) => ({ ...c, nodes: c.nodes.map((n) => ({ ...n, r: want })) })) })

    return (
      <Panel id="together" title="Together">
        <ul className="checks">
          <li>
            {ok(centred)}
            <span>{centred ? 'Centred inside the other shape.' : offCentre((r - l) / 2, (btm - t) / 2)}</span>
            {!centred && <button onClick={centre}>Centre</button>}
          </li>
          {centred && (
            <li>
              {ok(gridded)}
              <span>{gridded ? `Sits on the ${fmt(grid)} grid.` : `Lands on ${fmt(ib.x)}, ${fmt(ib.y)}: off the ${fmt(grid)} grid.`}</span>
              {!gridded && (
                <button title="Resize the inner shape to the nearest size that centres on the grid" onClick={fitToGrid}>
                  Fit to grid
                </button>
              )}
            </li>
          )}
          <li>
            {ok(gap >= stroke)}
            <span>
              Gap {fmt(Math.max(0, gap))} of ink{gap >= stroke ? '.' : `, under one stroke (${fmt(stroke)}): may blur at small sizes.`}
            </span>
          </li>
          {showCorners && (
            <li>
              {ok(false)}
              <span>
                Inner corners {fmt(radius(inner))}; {fmt(want)} keeps the gap even all round.
              </span>
              <button onClick={matchCorners}>Match corners</button>
            </li>
          )}
        </ul>
      </Panel>
    )
  }

  const across = Math.max(bb.x - (ba.x + ba.w), ba.x - (bb.x + bb.w))
  const down = Math.max(bb.y - (ba.y + ba.h), ba.y - (bb.y + bb.h))
  if (across <= 0 && down <= 0) {
    const filled = pair.every((s) => s.fill)
    return (
      <Panel id="together" title="Together">
        <p className="hint">
          {filled
            ? 'Two filled shapes that touch show a faint seam where they meet. Merge them (under Combine) into one shape and the seam goes.'
            : 'They overlap. Merge or Cut out (under Combine) joins them, or move one clear to check the gap.'}
        </p>
      </Panel>
    )
  }
  const sideBySide = across > 0
  const gap = (sideBySide ? across : down) - stroke
  // Line the smaller shape up with the bigger one, along the other axis.
  const [big, small] = ba.w * ba.h >= bb.w * bb.h ? [ba, pair[1]] : [bb, pair[0]]
  const sb = boundsOf([small])!
  const off = sideBySide ? sb.y + sb.h / 2 - (big.y + big.h / 2) : sb.x + sb.w / 2 - (big.x + big.w / 2)
  const lined = Math.abs(off) < 1e-3
  return (
    <Panel id="together" title="Together">
      <ul className="checks">
        <li>
          {ok(gap >= stroke)}
          <span>
            Gap {fmt(gap)} of ink{gap >= stroke ? '.' : `, under one stroke (${fmt(stroke)}): may blur at small sizes.`}
          </span>
        </li>
        <li>
          {ok(lined)}
          <span>{lined ? `${sideBySide ? 'Middles' : 'Centres'} line up.` : `${sideBySide ? 'Middles' : 'Centres'} are ${fmt(Math.abs(off))} apart.`}</span>
          {!lined && <button onClick={() => replace(alignShapes([small], sideBySide ? 'middle' : 'center', big)[0])}>Line up</button>}
        </li>
      </ul>
    </Panel>
  )
}
