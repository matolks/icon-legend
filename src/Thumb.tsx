import { shapeD, strokeD } from './core/geometry'
import type { Shape } from './core/model'

/** A small live drawing of some shapes, the way the exported SVG draws them. */
export function Thumb({ shapes, size, strokeWidth, px = 64, label }: { shapes: Shape[]; size: number; strokeWidth: number; px?: number; label?: string }) {
  return (
    <svg className="thumb" width={px} height={px} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {shapes
        .filter((s) => !s.hidden)
        .map((s) => {
          const d = shapeD(s)
          const rule = s.contours.length > 1 ? 'evenodd' : undefined
          if (s.fill && s.stroke) {
            return (
              <g key={s.id}>
                <path d={d} fill="currentColor" stroke="none" fillRule={rule} />
                <path d={strokeD(s)} />
              </g>
            )
          }
          return <path key={s.id} d={d} fill={s.fill ? 'currentColor' : 'none'} stroke={s.stroke ? undefined : 'none'} fillRule={rule} />
        })}
    </svg>
  )
}
