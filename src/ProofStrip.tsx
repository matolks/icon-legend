import { useState } from 'react'
import { shapeD, strokeD } from './core/geometry'
import { shapesFor, sizesOf, type Icon } from './core/model'
import type { Editor } from './store'

const COMPARE = 64

export function Glyph({ icon, size, display }: { icon: Icon; size: number; display: number }) {
  const v = icon.variants[size]
  return (
    <svg className="glyph" width={display} height={display} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      {shapesFor(icon, size).map((s) =>
        s.fill && s.stroke ? (
          <g key={s.id}>
            <path d={shapeD(s)} fill="currentColor" fillRule="evenodd" />
            <path d={strokeD(s)} fill="none" stroke="currentColor" strokeWidth={v.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ) : (
          <path
            key={s.id}
            d={shapeD(s)}
            fill={s.fill ? 'currentColor' : 'none'}
            fillRule="evenodd"
            stroke={s.stroke ? 'currentColor' : 'none'}
            strokeWidth={v.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ),
      )}
    </svg>
  )
}

export function ProofStrip({ ed }: { ed: Editor }) {
  const { icon, size } = ed
  const [custom, setCustom] = useState('')

  const add = () => {
    const n = Math.round(Number(custom))
    if (n >= 8 && n <= 256) {
      ed.addSize(n)
      setCustom('')
    }
  }

  return (
    <footer className="proof" aria-label="Sizes">
      {sizesOf(icon).map((s) => {
        const v = icon.variants[s]
        const state = s === icon.source ? 'source' : v.shapes ? 'drawn' : 'follows'
        const stateLabel = state === 'source' ? 'main' : state === 'drawn' ? 'own drawing' : `copy of ${icon.source}`
        return (
          <div key={s} className={s === size ? 'tile on' : 'tile'}>
            <button className="tile-main" aria-pressed={s === size} onClick={() => ed.setSize(s)}>
              <span className="tile-art">
                <span className="true-size">
                  <Glyph icon={icon} size={s} display={s} />
                </span>
                <span className="compare">
                  <Glyph icon={icon} size={s} display={COMPARE} />
                </span>
              </span>
              <span className="tile-meta">
                <b>{s}</b>
                <span>{v.strokeWidth} stroke</span>
                <span className={`state state-${state}`}>{stateLabel}</span>
              </span>
            </button>
            {s !== icon.source && (
              <button className="tile-x" aria-label={`Remove ${s} px version`} onClick={() => ed.removeSize(s)}>
                ×
              </button>
            )}
          </div>
        )
      })}
      <form
        className="add-size"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <label>
          <span>Add size</span>
          <input type="number" min={8} max={256} placeholder="64" value={custom} onChange={(e) => setCustom(e.target.value)} />
        </label>
        <button type="submit" disabled={!custom}>Add</button>
      </form>
    </footer>
  )
}
