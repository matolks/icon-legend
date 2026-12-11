import { useState } from 'react'
import { styleSizes, styleStroke, type LibraryStyle } from './core/model'
import type { Editor } from './store'

/**
 * The library's sizes and the stroke at each: what every new icon starts with. Saving can also
 * bring the icons already in the library in line, as one undo step.
 */
export function StyleForm({ ed, onDone }: { ed: Editor; onDone: () => void }) {
  const style = ed.library.style
  const [rows, setRows] = useState(() => styleSizes(style).map((s) => ({ size: s, stroke: styleStroke(style, s) })))
  const [adding, setAdding] = useState('')
  const [everyIcon, setEveryIcon] = useState(false)

  const add = () => {
    const n = Math.round(Number(adding))
    if (n >= 8 && n <= 256 && !rows.some((r) => r.size === n)) setRows([...rows, { size: n, stroke: styleStroke(undefined, n) }].sort((a, b) => a.size - b.size))
    setAdding('')
  }
  const save = () => {
    const next: LibraryStyle = { ...style, sizes: rows.map((r) => r.size), strokes: Object.fromEntries(rows.map((r) => [r.size, r.stroke])) }
    ed.setStyle(next, everyIcon)
    onDone()
  }
  const missing = ed.library.icons.filter((i) => rows.some((r) => !i.variants[r.size])).length

  return (
    <div className="style-form" role="dialog" aria-label="Sizes and strokes">
      <p className="lib-heading">Sizes and strokes</p>
      {style?.locked && <p className="hint">The style is locked. Change strokes in Style…, or unlock it there.</p>}
      <table>
        <thead>
          <tr>
            <th scope="col">Size</th>
            <th scope="col">Stroke</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.size}>
              <td>{r.size}</td>
              <td>
                <input
                  type="number"
                  min={0.25}
                  step={0.25}
                  value={r.stroke}
                  aria-label={`Stroke at ${r.size}`}
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, stroke: Math.max(0.25, Number(e.target.value) || 0.25) } : x)))}
                />
              </td>
              <td>
                {rows.length > 1 && (
                  <button className="tile-x" aria-label={`Drop ${r.size} from new icons`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                    ×
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form
        className="style-add"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input type="number" min={8} max={256} placeholder="32" value={adding} aria-label="Add a size" onChange={(e) => setAdding(e.target.value)} />
        <button type="submit" disabled={!adding}>Add size</button>
      </form>
      <label className="style-every">
        <input type="checkbox" checked={everyIcon} onChange={(e) => setEveryIcon(e.target.checked)} />
        <span>
          Also update the {ed.library.icons.length} icons here{missing ? `, adding the sizes ${missing === 1 ? 'one lacks' : `${missing} lack`}` : ''}. Their drawings stay as they are; ⌘Z undoes it.
        </span>
      </label>
      <div className="lib-actions">
        <button className="primary" disabled={!!style?.locked} title={style?.locked ? 'The style is locked. Change it in Style…, or unlock it there.' : undefined} onClick={save}>
          Save
        </button>
        <button onClick={onDone}>Cancel</button>
      </div>
    </div>
  )
}
