import { useState } from 'react'
import { isAxisLine, lineAngle, type SymMode } from './core/geometry'

/** The extra symmetries offered beside left ↔ right and top ↕ bottom. */
const ANGLES = [45, 135, 30, 60, 120, 150]
const TURNS = [2, 3, 4, 5, 6, 8]

/** Left ↔ right and top ↕ bottom: the two that get buttons of their own. */
export const isMainMode = (m: SymMode) => m.kind === 'mirror' && isAxisLine(m.angle)

export const sameMode = (a: SymMode, b: SymMode) =>
  a.kind === 'mirror' ? b.kind === 'mirror' && lineAngle(a.angle) === lineAngle(b.angle) : b.kind === 'turn' && a.n === b.n

/** A short name: "45°" for a slanted line, "×4" for four turns. */
export const modeLabel = (m: SymMode) => (m.kind === 'mirror' ? `${lineAngle(m.angle)}°` : `×${m.n}`)

export const modeTitle = (m: SymMode) =>
  m.kind === 'mirror'
    ? `Mirror across a line at ${lineAngle(m.angle)}°`
    : `The same ${m.n} times round the centre, like ${m.n === 4 ? 'a plus or a flower' : m.n === 2 ? 'an S' : 'a star or a gear'}`

/** A small icon for a symmetry: the line at its angle, or spokes for turning. */
export function ModeIcon({ mode }: { mode: SymMode }) {
  if (mode.kind === 'mirror') {
    const t = (lineAngle(mode.angle) * Math.PI) / 180
    const dx = 6.5 * Math.cos(t)
    const dy = -6.5 * Math.sin(t)
    return (
      <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
        <path d={`M${8 - dx} ${8 - dy}L${8 + dx} ${8 + dy}`} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      </svg>
    )
  }
  const spokes = Array.from({ length: mode.n }, (_, i) => {
    const a = ((-90 + (360 * i) / mode.n) * Math.PI) / 180
    return `M8 8L${8 + 6 * Math.cos(a)} ${8 + 6 * Math.sin(a)}`
  }).join('')
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
      <path d={spokes} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  )
}

/**
 * Pick a symmetry beyond the two main ones: a mirror line at an angle (a few common ones, or
 * any typed in), or a number of turns around a centre.
 */
export function SymPicker({ mode, setMode }: { mode: SymMode; setMode: (m: SymMode) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  const angle = mode.kind === 'mirror' ? lineAngle(mode.angle) : null
  const chip = (m: SymMode) => (
    <button
      key={modeLabel(m)}
      type="button"
      role="radio"
      aria-checked={sameMode(mode, m)}
      className={sameMode(mode, m) ? 'sym-chip on' : 'sym-chip'}
      title={modeTitle(m)}
      onClick={() => setMode(m)}
    >
      <ModeIcon mode={m} />
      {modeLabel(m)}
    </button>
  )
  return (
    <div className="sym-picker">
      <div className="sym-picker-row" role="radiogroup" aria-label="Mirror line at an angle">
        <span className="sym-picker-label">Line at</span>
        {ANGLES.map((a) => chip({ kind: 'mirror', angle: a }))}
        <label className="sym-angle" title="Any angle, counted counter-clockwise from level: 90° is upright, 0° is level">
          <input
            type="number"
            step={1}
            value={typed ?? (angle !== null && !ANGLES.includes(angle) ? angle : '')}
            placeholder="°"
            aria-label="Line angle in degrees"
            onChange={(e) => {
              setTyped(e.target.value)
              const v = Number(e.target.value)
              if (e.target.value !== '' && Number.isFinite(v)) setMode({ kind: 'mirror', angle: lineAngle(v) })
            }}
            onBlur={() => setTyped(null)}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          °
        </label>
      </div>
      <div className="sym-picker-row" role="radiogroup" aria-label="Turns around the centre">
        <span className="sym-picker-label">Turns</span>
        {TURNS.map((n) => chip({ kind: 'turn', n }))}
      </div>
    </div>
  )
}
