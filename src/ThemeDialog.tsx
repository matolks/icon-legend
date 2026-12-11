import { useEffect, useRef, useState } from 'react'
import { checkTheme, COLOR_FIELDS, isColor, ROLE_LABEL, ROLE_USE, SIZE_ROLES, themeFromText, type Mode, type Theme } from './core/theme'
import { contrastIssues, paletteFrom } from './core/palette'
import type { Icon } from './core/model'
import { SCENES } from './previewScenes'
import { Surf } from './previewSpots'
import { lookOf, varsOf } from './previewTheme'

/** The scenes shown beside the form while a theme is edited. */
const LIVE = SCENES.filter((s) => ['Tab bar', 'Buttons', 'List row'].includes(s.title))

const HEX6 = /^#[0-9a-f]{6}$/i
/** <input type=color> only takes #rrggbb; expand #rgb and leave anything else to the text box. */
const pickable = (v: string) => (HEX6.test(v) ? v : /^#[0-9a-f]{3}$/i.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}` : null)

/**
 * Make or change one preview theme: both palettes, corner radius, font and the icon size for
 * each role. Start from one accent colour, from pasted CSS variables or a tokens file, or by
 * hand; a live preview beside the form shows the result, and low contrast is flagged.
 */
export function ThemeDialog({ theme, title, icon, startWithImport, onSave, onClose }: { theme: Theme; title: string; icon?: Icon; startWithImport?: boolean; onSave: (t: Theme) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(theme)
  const [mode, setMode] = useState<Mode>('light')
  const [importing, setImporting] = useState(!!startWithImport)
  const [pasted, setPasted] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [accent, setAccent] = useState(() => pickable(theme.light.accent) ?? '#2563eb')
  const fromAccent = () => {
    setDraft({ ...draft, light: paletteFrom(accent, 'light'), dark: paletteFrom(accent, 'dark') })
    setNote('Built both palettes from the accent. Adjust any colour below.')
  }
  const issues = contrastIssues(draft[mode])

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const setColor = (key: string, v: string) => setDraft({ ...draft, [mode]: { ...draft[mode], [key]: v } })
  const read = () => {
    try {
      const { theme: t, filled } = themeFromText(pasted, draft)
      setDraft({ ...t, id: draft.id, name: draft.name })
      setNote(`Filled ${filled.length}: ${filled.join(', ')}. Check the rest before saving.`)
      setImporting(false)
      setError('')
    } catch (e) {
      setNote('')
      setError((e as Error).message)
    }
  }
  const save = () => {
    try {
      onSave(checkTheme(draft, draft))
      dialog.current?.close()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <dialog ref={dialog} className="export-dialog theme-dialog" aria-labelledby="theme-title" onClose={onClose}>
      <div className="ex-body">
        <div className="ex-head">
          <h2 id="theme-title">{title}</h2>
          <button className="pv-link" onClick={() => setImporting(!importing)} aria-expanded={importing}>
            {importing ? 'Back to the form' : 'Import CSS or tokens'}
          </button>
        </div>

        {importing ? (
          <>
            <label className="gen-field">
              <span>Paste CSS custom properties (a :root and a .dark block work best) or a JSON tokens file</span>
              <textarea rows={12} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={':root {\n  --background: #ffffff;\n  --foreground: #0a0a0a;\n  --primary: #2563eb;\n  --radius: 0.75rem;\n}\n.dark {\n  --background: #0a0a0a;\n  ...\n}'} autoFocus />
            </label>
            <p className="status">It looks for names like background, card, foreground, muted, primary, destructive, radius and font. Nothing leaves this browser.</p>
          </>
        ) : (
          <div className="theme-layout">
          <div className="theme-form">
            <div className="theme-quick">
              <label className="theme-accent">
                <input type="color" value={accent} onChange={(e) => setAccent(e.target.value)} aria-label="Accent colour" />
                <span>
                  <b>Start from one colour</b>
                  <small>Pick your brand accent and the rest of both palettes is worked out, readable on light and dark.</small>
                </span>
              </label>
              <button onClick={fromAccent}>Build palette</button>
            </div>
            <div className="gen-row">
              <label className="gen-field">
                <span>Name</span>
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </label>
              <label className="gen-field theme-narrow">
                <span>Card radius, px</span>
                <input type="number" min={0} max={48} value={draft.radius} onChange={(e) => setDraft({ ...draft, radius: Number(e.target.value) })} />
              </label>
            </div>
            <label className="gen-field">
              <span>Font</span>
              <input value={draft.font} onChange={(e) => setDraft({ ...draft, font: e.target.value })} style={{ fontFamily: draft.font }} />
            </label>

            <div className="theme-colors">
              <div className="seg" role="radiogroup" aria-label="Palette">
                {(['light', 'dark'] as Mode[]).map((m) => (
                  <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)}>
                    {m === 'light' ? 'Light' : 'Dark'}
                  </button>
                ))}
              </div>
              <div className="theme-grid" style={{ background: draft[mode].background, color: draft[mode].text, fontFamily: draft.font }}>
                {COLOR_FIELDS.map((f) => {
                  const v = draft[mode][f.key]
                  const hex = pickable(v)
                  return (
                    <label key={f.key} className="theme-color">
                      <input type="color" value={hex ?? '#808080'} disabled={!hex} title={hex ? `Pick ${f.label}` : 'Type this colour; the picker only takes #rrggbb'} onChange={(e) => setColor(f.key, e.target.value)} aria-label={`${f.label} picker`} />
                      <span>{f.label}</span>
                      <input className={isColor(v) ? '' : 'bad'} value={v} onChange={(e) => setColor(f.key, e.target.value)} aria-label={f.label} spellCheck={false} />
                    </label>
                  )
                })}
              </div>
              {issues.length > 0 && (
                <ul className="theme-issues" aria-label="Contrast warnings">
                  {issues.map((i) => (
                    <li key={i.what}>
                      {i.what}: {i.ratio}:1, aim for {i.want}:1
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <fieldset className="theme-sizes">
              <legend>Icon sizes, px</legend>
              {SIZE_ROLES.map((r) => (
                <label key={r} title={ROLE_USE[r]}>
                  <span>{ROLE_LABEL[r]}</span>
                  <input type="number" min={6} max={256} step={1} value={draft.sizes[r]} onChange={(e) => setDraft({ ...draft, sizes: { ...draft.sizes, [r]: Number(e.target.value) } })} />
                  <small>{ROLE_USE[r]}</small>
                </label>
              ))}
            </fieldset>
            <p className="status">Want an agent to do this? In Claude Code or Codex with icon-legend's MCP server, ask it to run the setup_theme prompt. It reads your app's tokens and saves the theme here.</p>
          </div>
          {icon && <LivePreview theme={draft} icon={icon} />}
          </div>
        )}

        {note && <p className="status">{note}</p>}
        {error && (
          <p className="status bad" role="alert">
            {error}
          </p>
        )}
        <footer className="ex-foot">
          <span className="ex-gap" />
          <button onClick={() => dialog.current?.close()}>Cancel</button>
          {importing ? (
            <button className="primary" disabled={!pasted.trim()} onClick={read}>
              Read it
            </button>
          ) : (
            <button className="primary" onClick={save}>
              Save theme
            </button>
          )}
        </footer>
      </div>
    </dialog>
  )
}

/** The theme being edited, on a few scenes in light and dark, so changes show as they're made. */
function LivePreview({ theme, icon }: { theme: Theme; icon: Icon }) {
  return (
    <div className="theme-live" aria-label="Live preview">
      {(['light', 'dark'] as Mode[]).map((m) => {
        const look = lookOf(theme, m)
        return (
          <div key={m} className={`pv-stage theme-live-stage ${m}`} style={varsOf(look)}>
            {LIVE.map((sc) => (
              <div key={sc.title} className="pv-scene-row">
                {sc.spots.slice(0, 3).map((sp) => (
                  <Surf key={sp.name} on={sp.on} z={1}>
                    {sp.render({ icon, look, z: 1, px: theme.sizes[sp.role] })}
                  </Surf>
                ))}
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
