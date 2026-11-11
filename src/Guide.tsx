import { useState } from 'react'
import { shapeD } from './geometry'
import { KEYLINES, keylineBox, keylineGuides, MASTERS, onGrid, SPACING, strokeFor, type Keyline, type Master } from './guideRules'

const fmt = (n: number) => String(Math.round(n * 1000) / 1000)
const STEPS = [
  { v: 0.5, label: '½' },
  { v: 0.25, label: '¼' },
  { v: 1, label: '1' },
]

/** A tiny canvas showing the shape on its grid, with Material's keylines faint behind it. */
function Specimen({ k, master }: { k: Keyline; master: Master }) {
  const g = keylineGuides(master)
  const shape = k.make(keylineBox(k, master))
  return (
    <svg className="specimen" viewBox={`-0.5 -0.5 ${master + 1} ${master + 1}`} width="56" height="56" aria-hidden="true">
      <rect className="sp-paper" width={master} height={master} />
      <circle className="sp-key" cx={master / 2} cy={master / 2} r={g.circle.w / 2} />
      <rect className="sp-key" x={g.square.x} y={g.square.y} width={g.square.w} height={g.square.h} />
      <path className="sp-ink" d={shapeD(shape)} strokeWidth={strokeFor(master)} />
    </svg>
  )
}

function Field({ label, value, onChange, step = 0.25 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return (
    <label className="g-field">
      <span>{label}</span>
      <input type="number" step={step} value={value} onChange={(e) => e.target.value !== '' && onChange(Number(e.target.value))} />
    </label>
  )
}

export function Guide({ onUse, editSize }: { onUse: (k: Keyline, master: Master) => void; editSize: number }) {
  const [master, setMaster] = useState<Master>(16)
  const s = strokeFor(master)

  // Centring calculator
  const [outer, setOuter] = useState(12)
  const [inner, setInner] = useState(8)
  const [step, setStep] = useState(0.5)
  const offset = (outer - inner) / 2
  const ok = onGrid(offset, step)
  const nearby = Array.from({ length: 13 }, (_, i) => Math.round((inner - 1.5 + i * 0.25) * 100) / 100).filter((v) => v > 0 && v < outer)

  // Gap and corner calculators
  const [gap, setGap] = useState(1.5)
  const [outerR, setOuterR] = useState(3)
  const [dist, setDist] = useState(3)

  return (
    <main className="guide">
      <header className="g-head">
        <div>
          <h1>Guide</h1>
          <p>Sizes and spacing that look right, for the {master} master. Every number is in grid units; strokes are {s}.</p>
        </div>
        <div className="seg" role="radiogroup" aria-label="Master">
          {MASTERS.map((m) => (
            <button key={m} role="radio" aria-checked={m === master} className={m === master ? 'on' : ''} onClick={() => setMaster(m)}>
              {m} master
            </button>
          ))}
        </div>
      </header>

      <section className="g-section">
        <h2>Shapes that look the same size</h2>
        <p className="g-lead">
          Round and pointed shapes fill less of their box, so they're drawn bigger to look as big as a square. Position is what centres the shape on
          the canvas. <b>Use</b> adds it to the icon you're editing{editSize !== master ? `, scaled to its ${editSize} px size` : ''}.
        </p>
        <table className="gtable">
          <thead>
            <tr>
              <th scope="col">Shape</th>
              <th scope="col">Size</th>
              <th scope="col">Centred at</th>
              <th scope="col">½ grid</th>
              <th scope="col">Why</th>
              <th scope="col"><span className="sr">Use</span></th>
            </tr>
          </thead>
          <tbody>
            {KEYLINES.map((k) => {
              const b = keylineBox(k, master)
              const grid = onGrid(b.x) && onGrid(b.y)
              return (
                <tr key={k.id}>
                  <th scope="row">
                    <span className="g-shape">
                      <Specimen k={k} master={master} />
                      <span>
                        {k.label}
                        <small className={k.source === 'Material keyline' ? 'src mat' : 'src'}>{k.source}</small>
                      </span>
                    </span>
                  </th>
                  <td className="num">
                    {fmt(b.w)} × {fmt(b.h)}
                  </td>
                  <td className="num">
                    x {fmt(b.x)}, y {fmt(b.y)}
                  </td>
                  <td className={grid ? 'num yes' : 'num no'}>{grid ? '✓' : '¼ only'}</td>
                  <td className="why">{k.note}</td>
                  <td>
                    <button onClick={() => onUse(k, master)}>Use</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <p className="g-note">
          Measure the path, not the ink: a {s} stroke spreads {s / 2} past every edge. Then trust your eye. Check icons side by side at true size in
          Preview and nudge whichever looks bigger.
        </p>
      </section>

      <section className="g-section">
        <h2>Centring one shape on another</h2>
        <p className="g-lead">
          Each side gets half the difference. For the result to land on your snap grid, the difference has to be twice the step: whole numbers on
          the ½ grid. Align centres them exactly either way; this tells you whether they'll also sit on the grid.
        </p>
        <div className="calc">
          <div className="calc-in">
            <Field label="Outer size" value={outer} onChange={setOuter} />
            <Field label="Inner size" value={inner} onChange={setInner} />
            <label className="g-field">
              <span>Snap</span>
              <div className="seg">
                {STEPS.map((x) => (
                  <button key={x.v} className={x.v === step ? 'on' : ''} aria-pressed={x.v === step} onClick={() => setStep(x.v)}>
                    {x.label}
                  </button>
                ))}
              </div>
            </label>
          </div>
          <div className={ok ? 'calc-out ok' : 'calc-out bad'}>
            <span className="formula">
              ({fmt(outer)} − {fmt(inner)}) ÷ 2 = <b>{fmt(offset)}</b>
            </span>
            <span>{ok ? `On the ${STEPS.find((x) => x.v === step)?.label} grid.` : `Off the ${STEPS.find((x) => x.v === step)?.label} grid. Try a size marked ✓ below.`}</span>
          </div>
        </div>
        <div className="chips" role="list" aria-label="Nearby inner sizes">
          {nearby.map((v) => {
            const good = onGrid((outer - v) / 2, step)
            return (
              <button key={v} role="listitem" className={['chip', good ? 'good' : '', v === inner ? 'on' : ''].join(' ')} onClick={() => setInner(v)}>
                {fmt(v)} {good ? '✓' : ''}
              </button>
            )
          })}
        </div>
      </section>

      <section className="g-section">
        <h2>Spacing</h2>
        <p className="g-lead">Worked out from the {master} master's {s} stroke. Change the stroke and these scale with it.</p>
        <table className="gtable spacing">
          <thead>
            <tr>
              <th scope="col">Rule</th>
              <th scope="col">{master} master</th>
              <th scope="col">Why</th>
            </tr>
          </thead>
          <tbody>
            {SPACING.map((r) => (
              <tr key={r.label}>
                <th scope="row">{r.label}</th>
                <td className="num">
                  {fmt(r.value(s, master))} <small>{r.unit}</small>
                </td>
                <td className="why">{r.why}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="calc-grid">
          <div className="calc">
            <h3>Gap to path distance</h3>
            <div className="calc-in">
              <Field label="Ink gap you want" value={gap} onChange={setGap} />
            </div>
            <div className={gap >= s ? 'calc-out ok' : 'calc-out bad'}>
              <span className="formula">
                {fmt(gap)} + {s} stroke = <b>{fmt(gap + s)}</b> between paths
              </span>
              <span>{gap >= s ? 'Clear enough at small sizes.' : `Under one stroke (${s}); the parts may blur together.`}</span>
            </div>
          </div>
          <div className="calc">
            <h3>Corners that stay parallel</h3>
            <div className="calc-in">
              <Field label="Outer radius" value={outerR} onChange={setOuterR} />
              <Field label="Distance between paths" value={dist} onChange={setDist} />
            </div>
            <div className="calc-out ok">
              <span className="formula">
                {fmt(outerR)} − {fmt(dist)} = <b>{fmt(Math.max(0, outerR - dist))}</b> inner radius
              </span>
              <span>
                {outerR - dist <= 0
                  ? 'The inner corner goes square.'
                  : outerR - dist < s / 2
                    ? `Under ${s / 2}, so the round join hides it: it will look square.`
                    : 'Nested rounded shapes keep an even gap all the way round.'}
              </span>
            </div>
          </div>
        </div>
      </section>
    </main>
  )
}
