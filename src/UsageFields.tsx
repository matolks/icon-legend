import { useState } from 'react'
import { ROLE_LABEL, SIZE_ROLES, type SizeRole } from './core/theme'
import { cleanUsage, SELECTED, SELECTED_LABEL, usageOf, usageRows, usageTheme, type Selected } from './core/usage'
import type { Editor } from './store'

/**
 * Where icons go in an app: the size role per place, tap area, label gap and selected state.
 * Each change saves at once (one undo step) and travels with the library: usage.md in the
 * SVG download and get_usage over the MCP.
 */
export function UsageFields({ ed }: { ed: Editor }) {
  const style = ed.library.style
  const u = usageOf(style)
  const theme = usageTheme(style)
  const [notes, setNotes] = useState(u.notes ?? '')
  const change = (next: Record<string, unknown>) => ed.setUsage(cleanUsage(next, style?.usage))

  return (
    <fieldset className="style-usage">
      <legend>Where icons go</legend>
      <p className="style-note">Sizes for the apps that use these icons, from the {theme.name} theme. Saved with the library, in usage.md when you download SVGs, and read by coding agents over the MCP.</p>
      <div className="usage-rows">
        {usageRows(style, theme).map((r) => (
          <label key={r.place} className="usage-row">
            <span>{r.label}</span>
            <select value={r.role} onChange={(e) => change({ places: { [r.place]: e.target.value as SizeRole } })}>
              {SIZE_ROLES.map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABEL[role]} · {theme.sizes[role]} px
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="usage-row">
        <span>Smallest tap area</span>
        <input type="number" min={16} max={96} value={u.target} onChange={(e) => e.target.value && change({ target: Number(e.target.value) })} aria-label="Smallest tap area in px" />
      </div>
      <div className="usage-row">
        <span>Gap to label</span>
        <input type="number" min={0} max={32} value={u.gap} onChange={(e) => e.target.value && change({ gap: Number(e.target.value) })} aria-label="Gap to label in px" />
      </div>
      <label className="usage-row">
        <span>Selected tab or toggle</span>
        <select value={u.selected} onChange={(e) => change({ selected: e.target.value as Selected })}>
          {SELECTED.map((s) => (
            <option key={s} value={s}>
              {SELECTED_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="gen-field">
        <span>Notes on placing icons</span>
        <textarea rows={2} value={notes} placeholder="Tab bar icons always have labels. No icons in body text." onChange={(e) => setNotes(e.target.value)} onBlur={() => notes.trim() !== (u.notes ?? '') && change({ notes })} />
      </label>
      {style?.usage && (
        <button className="link" onClick={() => { setNotes(''); ed.setUsage(undefined) }}>
          Back to the defaults
        </button>
      )}
    </fieldset>
  )
}
