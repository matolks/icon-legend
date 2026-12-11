import type { Selection } from './Canvas'
import { alignShapes, boundsOf, mapPoints, type Box } from './core/geometry'
import { Panel } from './Panel'
import { classify, onGrid } from './core/guideRules'
import type { Shape } from './core/model'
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

type Props = { ed: Editor; selected: Shape[]; step: number; setSel: (s: Selection) => void }

/** How two selected shapes fit together, with one-click fixes. */
export function MatchPanel({ ed, selected, step }: Props) {
  if (selected.length === 2) return <Together ed={ed} pair={selected as [Shape, Shape]} step={step} />
  return null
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
