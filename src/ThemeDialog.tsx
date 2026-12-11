import { useEffect, useRef, useState } from 'react'
import { checkTheme, COLOR_FIELDS, isColor, ROLE_LABEL, ROLE_USE, SIZE_ROLES, type Mode, type Theme } from './core/theme'
import { contrastIssues, paletteFrom } from './core/palette'
import { agentPrompt, templateText, themeFromCode, type CodeInput, type FromCode } from './core/themeImport'
import { save as saveFile } from './download'
import type { Icon } from './core/model'
import { SCENES } from './previewScenes'
import { Surf } from './previewSpots'
import { lookOf, varsOf } from './previewTheme'

/** The scenes shown beside the form while a theme is edited. */
const LIVE = SCENES.filter((s) => ['Tab bar', 'Buttons', 'List row'].includes(s.title))

const HEX6 = /^#[0-9a-f]{6}$/i
/** <input type=color> only takes #rrggbb; expand #rgb and leave anything else to the text box. */
const pickable = (v: string) => (HEX6.test(v) ? v : /^#[0-9a-f]{3}$/i.test(v) ? `#${[...v.slice(1)].map((c) => c + c).join('')}` : null)

type Step = 'code' | 'review' | 'form'

/**
 * Make or change one preview theme. A new theme starts from the project's own code: drop or
 * paste its CSS, Tailwind config or tokens, or have a coding agent fill in theme.json, then
 * check what was found before saving. The full form (both palettes, radius, font, icon size
 * per role, or a palette from one accent) is there for fixing things by hand.
 */
export function ThemeDialog({ theme, title, icon, library, start = 'form', onSave, onClose }: { theme: Theme; title: string; icon?: Icon; library?: string; start?: 'code' | 'form'; onSave: (t: Theme) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, setDraft] = useState(theme)
  const [mode, setMode] = useState<Mode>('light')
  const [step, setStep] = useState<Step>(start)
  const [pasted, setPasted] = useState('')
  const [files, setFiles] = useState<CodeInput[]>([])
  const [result, setResult] = useState<FromCode | null>(null)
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
  const go = (s: Step) => {
    setStep(s)
    setError('')
    if (s !== 'form') setNote('')
  }
  const inputs = (): CodeInput[] => [...files, ...(pasted.trim() ? [{ name: files.length ? 'What you pasted' : undefined, text: pasted }] : [])]
  const read = () => {
    try {
      const r = themeFromCode(inputs(), draft)
      // A theme file names itself; otherwise the name stays as the dialog started it.
      setDraft({ ...r.theme, id: draft.id, name: r.theme.name !== draft.name ? r.theme.name : draft.name })
      setResult(r)
      go('review')
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return
    const added = await Promise.all([...list].map(async (f) => ({ name: f.name, text: await f.text() })))
    setFiles((now) => [...now.filter((x) => !added.some((a) => a.name === x.name)), ...added])
    setError('')
  }
  const copyPrompt = () => {
    navigator.clipboard?.writeText(agentPrompt(library)).then(
      () => setNote('Copied. Paste it into Claude Code, Codex or Cursor in your app’s repo, then drop the theme.json it writes here.'),
      () => setError('Couldn’t copy. Download the template instead and ask your agent to fill it in.'),
    )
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
          {step === 'form' ? (
            <button className="pv-link" onClick={() => go('code')}>
              Get from your code
            </button>
          ) : (
            <button className="pv-link" onClick={() => go('form')}>
              Edit by hand
            </button>
          )}
        </div>

        {step === 'code' ? (
          <div className="theme-code">
            <p className="theme-lead">Point it at your app and it picks up the colours, corner radius, font and icon sizes. You check them before anything is saved.</p>
            <div
              className={`theme-drop${files.length ? ' has' : ''}`}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                addFiles(e.dataTransfer.files)
              }}
            >
              <b>Drop your theme files here</b>
              <small>globals.css or app.css, tailwind.config, a tokens .json, or a theme.json your agent filled in. Several at once is fine.</small>
              <label className="theme-pick">
                <input type="file" multiple accept=".css,.scss,.less,.json,.js,.mjs,.cjs,.ts" onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
                Choose files…
              </label>
              {files.length > 0 && (
                <ul className="theme-files" aria-label="Files to read">
                  {files.map((f) => (
                    <li key={f.name}>
                      {f.name}
                      <button className="link" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}>×</button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <label className="gen-field">
              <span>Or paste it</span>
              <textarea rows={6} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={':root {\n  --background: #ffffff;\n  --primary: #2563eb;\n  --radius: 0.75rem;\n}\n.dark { --background: #0a0a0a; }'} spellCheck={false} />
            </label>
            <div className="theme-agent">
              <span>
                <b>Let your coding agent do it</b>
                <small>Copy a prompt for Claude Code, Codex or Cursor in your app’s repo. It reads the code and fills in theme.json; drop that file here. With icon-legend’s MCP server connected, it saves the theme straight to this library.</small>
              </span>
              <div className="theme-agent-buttons">
                <button onClick={copyPrompt}>Copy prompt</button>
                <button onClick={() => saveFile('theme.json', templateText(draft.name), 'application/json')}>Download theme.json</button>
              </div>
            </div>
            <p className="status">Nothing leaves this browser.</p>
          </div>
        ) : step === 'review' && result ? (
          <div className="theme-layout">
            <div className="theme-form theme-review">
              <label className="gen-field">
                <span>Name</span>
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              </label>
              <p className="theme-lead">
                Found {result.filled.length} of {result.filled.length + result.kept.length} values in {result.read.join(', ')}.
              </p>
              <div className="theme-swatches" aria-label="Found colours">
                {(['light', 'dark'] as Mode[]).map((m) => (
                  <div key={m} className="theme-swatch-row" style={{ background: draft[m].background, color: draft[m].text }}>
                    <small>{m === 'light' ? 'Light' : 'Dark'}</small>
                    {COLOR_FIELDS.map((f) => {
                      const src = result.sources[`${m}.${f.key}`]
                      return <span key={f.key} className={`theme-swatch${src ? '' : ' kept'}`} style={{ background: draft[m][f.key] }} title={`${f.label}: ${draft[m][f.key]}${src ? `, from ${src}` : ', kept from the starter'}`} />
                    })}
                  </div>
                ))}
              </div>
              <ul className="theme-found">
                <li>Corner radius {draft.radius} px{result.sources.radius ? '' : ', kept'}</li>
                <li style={{ fontFamily: draft.font }}>Font {draft.font.split(',')[0]}{result.sources.font ? '' : ', kept'}</li>
                <li>Icon sizes {SIZE_ROLES.map((r) => draft.sizes[r]).join(' / ')} px{SIZE_ROLES.some((r) => result.sources[`sizes.${r}`]) ? '' : ', kept'}</li>
              </ul>
              {result.kept.length > 0 && (
                <details className="theme-kept">
                  <summary>Not found, kept from the starter: {result.kept.length}</summary>
                  <p>{result.kept.join(', ')}</p>
                </details>
              )}
              {(['light', 'dark'] as Mode[]).flatMap((m) => contrastIssues(draft[m]).map((i) => ({ ...i, m }))).length > 0 && (
                <ul className="theme-issues" aria-label="Contrast warnings">
                  {(['light', 'dark'] as Mode[]).flatMap((m) =>
                    contrastIssues(draft[m]).map((i) => (
                      <li key={m + i.what}>
                        {m === 'light' ? 'Light' : 'Dark'}: {i.what} {i.ratio}:1, aim for {i.want}:1
                      </li>
                    )),
                  )}
                </ul>
              )}
            </div>
            {icon && <LivePreview theme={draft} icon={icon} />}
          </div>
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
          {step === 'code' ? (
            <button className="primary" disabled={!files.length && !pasted.trim()} onClick={read}>
              Read it
            </button>
          ) : (
            <>
              {step === 'review' && <button onClick={() => go('code')}>Back</button>}
              {step === 'review' && <button onClick={() => go('form')}>Adjust</button>}
              <button className="primary" onClick={save}>
                Save theme
              </button>
            </>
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
