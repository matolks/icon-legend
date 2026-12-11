import { shapeD } from './core/geometry'
import { makeShape, PRESETS, SPECS, type Preset } from './core/shapes'

export function ShapeThumb({ type, v, size = 20 }: { type: string; v: Record<string, number>; size?: number }) {
  const s = makeShape(type, v, { x: 2, y: 2, w: 12, h: 12 })
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
      <path d={shapeD(s)} fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinejoin="round" />
    </svg>
  )
}

/** Shown beside the tool rail while the Shape tool is on: pick a shape and its settings, then drag. */
export function ShapePicker({ preset, setPreset }: { preset: Preset; setPreset: (p: Preset) => void }) {
  const spec = SPECS[preset.type]
  return (
    <div className="shape-picker" role="group" aria-label="Shape to draw">
      <div className="shape-grid">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            className={p.id === preset.id ? 'shape-opt on' : 'shape-opt'}
            aria-pressed={p.id === preset.id}
            onClick={() => setPreset({ ...p, v: { ...p.v } })}
          >
            <ShapeThumb type={p.type} v={p.id === preset.id ? preset.v : p.v} />
            <span>{p.label}</span>
          </button>
        ))}
      </div>
      <div className="shape-params">
        {spec.params.map((q) => (
          <label key={q.key}>
            <span>
              {q.label} <b>{Math.round(preset.v[q.key] * 100) / 100}</b>
            </span>
            <input
              type="range"
              min={q.min}
              max={q.max}
              step={q.step}
              value={preset.v[q.key]}
              onChange={(e) => setPreset({ ...preset, v: { ...preset.v, [q.key]: Number(e.target.value) } })}
            />
          </label>
        ))}
        <p className="status">Drag on the canvas to draw. Settings stay adjustable until you edit the points.</p>
      </div>
    </div>
  )
}
