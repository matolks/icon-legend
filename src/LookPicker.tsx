import type { CSSProperties } from 'react'
import { endsVars } from './core/look'
import type { Icon } from './core/model'
import { lookToStyle, presetOf, STYLE_PRESETS, type Look } from './core/stylePresets'
import { Seg } from './StylePanel'
import { Thumb } from './Thumb'

/** Style presets, then the few settings that make a look: stroke, corners, outline or filled, ends, detail. */
export function LookPicker({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  const preset = presetOf(look)
  const set = (part: Partial<Look>) => onChange({ ...look, ...part })
  return (
    <div className="look-picker">
      <div className="look-presets" role="group" aria-label="Style presets">
        {STYLE_PRESETS.map((p) => (
          <button key={p.id} type="button" className={preset?.id === p.id ? 'look-preset on' : 'look-preset'} aria-pressed={preset?.id === p.id} onClick={() => onChange(p.look)}>
            <b>{p.name}</b>
            <small>{p.blurb}</small>
          </button>
        ))}
      </div>
      <label className="style-slider">
        <span>Stroke</span>
        <input type="range" min={0.5} max={3} step={0.25} value={look.stroke} onChange={(e) => set({ stroke: Number(e.target.value) })} />
        <output>{look.stroke}</output>
      </label>
      <label className="style-slider">
        <span>Corners</span>
        <input type="range" min={0} max={6} step={0.25} value={look.corner} onChange={(e) => set({ corner: Number(e.target.value) })} />
        <output>{look.corner}</output>
      </label>
      <div className="look-segs">
        <Seg label="Outline or filled" value={look.paint ?? 'outline'} choices={[{ value: 'outline', label: 'Outline' }, { value: 'filled', label: 'Filled' }]} onPick={(v) => set({ paint: v })} />
        <Seg
          label="Line ends"
          value={look.ends === 'square' || look.joins === 'miter' ? 'square' : 'round'}
          choices={[{ value: 'round', label: 'Round ends' }, { value: 'square', label: 'Square ends' }]}
          onPick={(v) => set(v === 'square' ? { ends: 'square', joins: 'miter' } : { ends: undefined, joins: undefined })}
        />
        <Seg label="Detail" value={look.detail} choices={[{ value: 'low', label: 'Simple' }, { value: undefined, label: 'Normal' }, { value: 'high', label: 'Detailed' }]} onPick={(v) => set({ detail: v })} />
      </div>
    </div>
  )
}

/** Sample icons in a look, at a large and an actual size. */
export function LookSamples({ icons, look }: { icons: Icon[]; look: Look }) {
  return (
    <ul className="look-samples" style={endsVars(lookToStyle(look)) as CSSProperties}>
      {icons.map((i) => {
        const v = i.variants[24]
        return (
          <li key={i.name}>
            <Thumb shapes={v.shapes ?? []} size={24} strokeWidth={v.strokeWidth} px={56} label={i.name} />
            <Thumb shapes={v.shapes ?? []} size={24} strokeWidth={v.strokeWidth} px={24} />
            <small>{i.name}</small>
          </li>
        )
      })}
    </ul>
  )
}
