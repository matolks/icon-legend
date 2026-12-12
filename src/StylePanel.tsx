import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { paintOf } from './core/paint'
import { askMake } from './agentClient'
import { isBlank } from './core/export'
import { atSize, endsVars, lookHint, lookOfLibrary, mergeLook, restyleIcon, restyleLibrary, type LookField } from './core/look'
import { shapesFor, styleSizes, styleStroke, withShapes, type Icon, type LibraryStyle, type Shape } from './core/model'
import { LOOK_SET, lookOf, lookToStyle, presetOf, STYLE_PRESETS } from './core/stylePresets'
import type { Editor } from './store'
import { Thumb } from './Thumb'
import { UsageFields } from './UsageFields'

const SAMPLE = 12
/** How many of the shown icons Claude redraws in the new look. */
const REDRAW = 4

type Choice<T> = { value: T | undefined; label: string }
export function Seg<T extends string>({ label, value, choices, onPick }: { label: string; value: T | undefined; choices: Choice<T>[]; onPick: (v: T | undefined) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {choices.map((c) => (
        <button key={c.label} className={value === c.value ? 'on' : ''} aria-pressed={value === c.value} onClick={() => onPick(c.value)}>
          {c.label}
        </button>
      ))}
    </div>
  )
}

/**
 * The library's look in one place: stroke at each size, corner radius, line ends and joins,
 * outline or filled, clear space at the edge and how much detail Claude aims for. A grid of
 * icons shows each change before and after, and applying it is one undo step.
 */
/** A note that saves when you leave it. */
function NoteField({ label, placeholder, value, onSave }: { label: string; placeholder: string; value?: string; onSave: (text: string) => void }) {
  const [text, setText] = useState(value ?? '')
  return (
    <label className="gen-field">
      <span>{label}</span>
      <textarea rows={2} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() !== (value ?? '') && onSave(text)} />
    </label>
  )
}

export function StylePanel({ ed, start, onClose }: { ed: Editor; start?: { style: LibraryStyle; fields: LookField[]; from?: string }; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const lib = ed.library
  const sizes = styleSizes(lib.style)
  const now = useMemo(() => lookOfLibrary(lib), [lib])
  const [draft, setDraft] = useState<LibraryStyle>(() => mergeLook(lib.style, start?.style ?? {}, start?.fields ?? []))
  const [touched, setTouched] = useState<Set<LookField>>(() => new Set(start?.fields ?? []))
  const [size, setSize] = useState(sizes.includes(24) ? 24 : sizes[sizes.length - 1])
  const [done, setDone] = useState<{ changed: number; check: { id: string; name: string; notes: string[] }[] } | null>(null)

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  const set = <K extends keyof LibraryStyle>(field: LookField, key: K, v: LibraryStyle[K]) => {
    setDraft((d) => ({ ...d, [key]: v }))
    setTouched((t) => new Set(t).add(field))
  }
  const setStroke = (s: number, v: number) => {
    setDraft((d) => ({ ...d, strokes: { ...d.strokes, [s]: v } }))
    setTouched((t) => new Set(t).add('strokes'))
  }

  const pickPreset = (look: (typeof STYLE_PRESETS)[number]['look']) => {
    setDraft((d) => ({ ...d, ...lookToStyle(look, lib.style) }))
    setTouched((t) => new Set([...t, ...LOOK_SET]))
  }
  const preset = presetOf({ ...lookOf(mergeLook(lib.style, draft, [...touched])) })

  // Which icons show: Other samples steps through the library a page at a time.
  const [page, setPage] = useState(0)
  // Claude's redraws of the first few shown icons, in the new look, by icon id.
  const [redraws, setRedraws] = useState<Map<string, Shape[]>>(new Map())
  const [useRedraws, setUseRedraws] = useState(true)
  const [redrawing, setRedrawing] = useState(false)
  const [redrawNote, setRedrawNote] = useState('')

  // A redraw shows one look; a new setting makes it stale.
  useEffect(() => setRedraws((r) => (r.size ? new Map() : r)), [draft])

  const fields = [...touched]
  const merged = useMemo(() => mergeLook(lib.style, draft, fields), [lib.style, draft, touched])
  const whole = useMemo(() => restyleLibrary(lib, merged, fields), [lib, merged])
  const flagged = new Set(whole.check.map((c) => c.id))
  const notes = new Map(whole.check.map((c) => [c.id, c.notes]))
  const after = new Map(whole.icons.map((i) => [i.id, i]))
  const drawnIcons = useMemo(() => lib.icons.filter((i) => !isBlank(i)), [lib.icons])
  const pages = Math.max(1, Math.ceil(drawnIcons.length / SAMPLE))
  const sample = useMemo(() => {
    const ordered = [...drawnIcons.filter((i) => flagged.has(i.id)), ...drawnIcons.filter((i) => !flagged.has(i.id))]
    const at = (page % pages) * SAMPLE
    return ordered.slice(at, at + SAMPLE)
  }, [drawnIcons, whole, page])

  const redrawSamples = async () => {
    setRedrawing(true)
    setRedrawNote('')
    const pick = sample.slice(0, REDRAW)
    const results = await Promise.allSettled(
      pick.map((icon) => {
        const s = icon.source
        const ask = ['Redraw this icon in the library’s new look. Keep the same idea and layout.', lookHint(merged, s)].filter(Boolean).join(' ')
        return askMake({ name: icon.name, size: s, strokeWidth: styleStroke(merged, s), ask, current: shapesFor(icon, s), count: 1, paint: icon.paint ?? merged.paint ?? paintOf(icon, s) })
      }),
    )
    const next = new Map<string, Shape[]>()
    results.forEach((r, k) => r.status === 'fulfilled' && r.value.versions[0] && next.set(pick[k].id, r.value.versions[0].shapes))
    const failed = results.find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
    setRedraws(next)
    setUseRedraws(true)
    setRedrawNote(failed ? `Claude couldn’t redraw ${next.size ? 'all of them' : 'them'}: ${(failed.reason as Error).message}` : '')
    setRedrawing(false)
  }
  const iconsChange = fields.some((f) => f !== 'detail' && f !== 'ends' && f !== 'joins')

  const apply = (icons: boolean) => {
    const result = ed.restyle(draft, fields, icons)
    // Claude's redraws replace those icons' main drawing, brought into the new look too.
    if (icons && useRedraws && redraws.size) {
      for (const icon of lib.icons) {
        const shapes = redraws.get(icon.id)
        if (shapes) ed.replaceIcon(restyleIcon(withShapes(icon, icon.source, shapes), merged, fields).icon)
      }
    }
    setDone(result)
  }
  const art = (icon: Icon) => {
    const s = icon.variants[size] ? size : icon.source
    return <Thumb shapes={shapesFor(icon, s)} size={s} strokeWidth={icon.variants[s].strokeWidth} px={40} label={icon.name} />
  }

  return (
    <dialog ref={dialog} className="export-dialog style-panel" aria-labelledby="style-title" onClose={onClose}>
      <div className="ex-body">
        <header className="ex-head">
          <h2 id="style-title">
            Style{start?.from ? ` from “${start.from}”` : ''}
            {lib.style?.locked && <small className="style-locked"> Locked</small>}
          </h2>
          <button aria-label="Close" className="ex-x" onClick={() => dialog.current?.close()}>×</button>
        </header>
        {done ? (
          <>
            <p className="status">
              {done.changed ? `Changed ${done.changed} ${done.changed === 1 ? 'icon' : 'icons'}. ⌘Z undoes it.` : 'Saved the style.'}
              {done.check.length > 0 && ` ${done.check.length} may need a look:`}
            </p>
            {done.check.length > 0 && (
              <ul className="style-check">
                {done.check.map((c) => (
                  <li key={c.id}>
                    <b>{c.name}</b> {c.notes.join(' ')}
                  </li>
                ))}
              </ul>
            )}
            <footer className="ex-foot">
              <span className="ex-gap" />
              <button className="primary" onClick={() => dialog.current?.close()}>Done</button>
            </footer>
          </>
        ) : (
          <div className="style-cols">
            <div className="style-controls">
              <label className="style-lock">
                <input type="checkbox" checked={!!lib.style?.locked} onChange={(e) => ed.setLocked(e.target.checked)} />
                <span>Lock this style. Once locked, only this panel changes it, with a preview; Claude’s MCP tools and Sizes and strokes can’t.</span>
              </label>
              <fieldset className="style-notes">
                <legend>Notes for Claude</legend>
                <NoteField label="About this library" placeholder="Icons for a banking app's tab bar and settings." value={lib.style?.about} onSave={(t) => ed.setNotes('about', t)} />
                <NoteField label="Style notes" placeholder="Friendly and rounded. No text inside icons. Keep arrows short." value={lib.style?.notes} onSave={(t) => ed.setNotes('notes', t)} />
                <p className="style-note">Sent with every drawing, here and through the MCP. Saved when you click away.</p>
              </fieldset>
              <UsageFields ed={ed} />
              <fieldset className="style-look-presets">
                <legend>Presets</legend>
                <div className="look-presets" role="group" aria-label="Style presets">
                  {STYLE_PRESETS.map((p) => (
                    <button key={p.id} className={preset?.id === p.id ? 'look-preset on' : 'look-preset'} aria-pressed={preset?.id === p.id} onClick={() => pickPreset(p.look)}>
                      <b>{p.name}</b>
                      <small>{p.blurb}</small>
                    </button>
                  ))}
                </div>
              </fieldset>
              {start?.from && <p className="hint">These come from “{start.from}”. Change any of them, or close to keep the library as it is.</p>}
              <fieldset>
                <legend>Stroke</legend>
                {sizes.map((s) => {
                  const v = draft.strokes?.[s] ?? styleStroke(lib.style, s)
                  return (
                    <label key={s} className="style-slider">
                      <span>{s} px</span>
                      <input type="range" min={0.25} max={Math.max(2, s / 6)} step={0.25} value={v} onChange={(e) => setStroke(s, Number(e.target.value))} />
                      <output>{v}</output>
                    </label>
                  )
                })}
              </fieldset>
              <fieldset>
                <legend>Corners</legend>
                <label className="style-slider">
                  <span>Radius</span>
                  <input type="range" min={0} max={6} step={0.25} value={draft.corner ?? now.corner ?? 0} onChange={(e) => set('corner', 'corner', Number(e.target.value))} />
                  <output>{atSize(draft.corner ?? now.corner ?? 0, size)}</output>
                </label>
                <p className="style-note">
                  Changes corners that are already rounded; sharp ones stay sharp.{now.corner !== undefined && ` Most icons here use about ${atSize(now.corner, size)} at ${size} px.`}
                </p>
              </fieldset>
              <fieldset>
                <legend>Line ends and joins</legend>
                <Seg label="Line ends" value={draft.ends ?? 'round'} choices={[{ value: 'round', label: 'Round' }, { value: 'square', label: 'Square' }, { value: 'butt', label: 'Flat' }]} onPick={(v) => set('ends', 'ends', v === 'round' ? undefined : v)} />
                <Seg label="Joins" value={draft.joins ?? 'round'} choices={[{ value: 'round', label: 'Round' }, { value: 'miter', label: 'Sharp' }, { value: 'bevel', label: 'Bevel' }]} onPick={(v) => set('joins', 'joins', v === 'round' ? undefined : v)} />
              </fieldset>
              <fieldset>
                <legend>Outline or filled</legend>
                <Seg label="Paint" value={draft.paint} choices={[{ value: undefined, label: 'As drawn' }, { value: 'outline', label: 'Outline' }, { value: 'filled', label: 'Filled' }]} onPick={(v) => set('paint', 'paint', v)} />
                <p className="style-note">
                  Now {now.outline} outline, {now.filled} filled. Small dots stay filled in an outline set.
                </p>
              </fieldset>
              <fieldset>
                <legend>Clear space at the edge</legend>
                <label className="style-slider">
                  <span>Padding</span>
                  <input type="range" min={0} max={4} step={0.5} value={draft.padding ?? now.padding ?? 2} onChange={(e) => set('padding', 'padding', Number(e.target.value))} />
                  <output>{atSize(draft.padding ?? now.padding ?? 2, size)}</output>
                </label>
                <p className="style-note">Icons that run into it shrink to fit. None grow.</p>
              </fieldset>
              <fieldset>
                <legend>Detail</legend>
                <Seg label="Detail" value={draft.detail} choices={[{ value: 'low', label: 'Simple' }, { value: undefined, label: 'Normal' }, { value: 'high', label: 'Detailed' }]} onPick={(v) => set('detail', 'detail', v)} />
                <p className="style-note">Guides what Claude draws from now on. Changes no icon.</p>
              </fieldset>
            </div>

            <div className="style-preview">
              <div className="style-preview-head">
                <span>Before and after{redraws.size > 0 && useRedraws ? ', then Claude' : ''}</span>
                {pages > 1 && <button onClick={() => setPage((p) => p + 1)}>Other samples</button>}
                {sizes.length > 1 && (
                  <select value={size} aria-label="Preview size" onChange={(e) => setSize(Number(e.target.value))}>
                    {sizes.map((s) => (
                      <option key={s} value={s}>
                        {s} px
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {sample.length ? (
                <ul className="style-grid">
                  {sample.map((icon) => (
                    <li key={icon.id} className={flagged.has(icon.id) ? 'flag' : ''} title={notes.get(icon.id)?.join(' ')}>
                      <span className="style-pair">
                        <span style={endsVars(lib.style) as CSSProperties}>{art(icon)}</span>
                        <span aria-hidden="true">→</span>
                        <span style={endsVars(merged) as CSSProperties}>{art(after.get(icon.id) ?? icon)}</span>
                        {useRedraws && redraws.has(icon.id) && (
                          <>
                            <span aria-hidden="true">→</span>
                            <span style={endsVars(merged) as CSSProperties} title="Claude’s redraw">
                              <Thumb shapes={redraws.get(icon.id)!} size={icon.source} strokeWidth={styleStroke(merged, icon.source)} px={40} label={`${icon.name}, redrawn`} />
                            </span>
                          </>
                        )}
                      </span>
                      <small>{icon.name}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">No icons yet. The style still guides new ones.</p>
              )}
              {sample.length > 0 && (
                <div className="style-redraw">
                  <button disabled={redrawing || !fields.length} onClick={redrawSamples} title="Claude redraws the first few shown icons in the new look, so you can see it on real icons">
                    {redrawing ? 'Redrawing…' : redraws.size ? 'Regenerate with Claude' : `Redraw ${Math.min(REDRAW, sample.length)} with Claude`}
                  </button>
                  {redraws.size > 0 && (
                    <label className="newlib-keep">
                      <input type="checkbox" checked={useRedraws} onChange={(e) => setUseRedraws(e.target.checked)} />
                      <span>Use Claude’s {redraws.size} redraws when applying</span>
                    </label>
                  )}
                  <p className="style-samples-note">{redrawNote || (fields.length ? 'Applying restyles every icon. Claude’s redraws, if you use them, replace just those icons.' : 'Pick a preset or move a setting first.')}</p>
                </div>
              )}
            </div>
          </div>
        )}
        {!done && (
          <footer className="ex-foot">
            <small className="gen-usage">
              {!fields.length
                ? 'Move a setting to see what changes.'
                : iconsChange
                  ? `Changes ${whole.changed} of ${lib.icons.length} icons${whole.check.length ? `, ${whole.check.length} worth a look` : ''}.`
                  : 'Changes how icons are drawn and exported; their shapes stay.'}
            </small>
            <span className="ex-gap" />
            <button onClick={() => dialog.current?.close()}>Cancel</button>
            {iconsChange && (
              <button disabled={!fields.length} onClick={() => apply(false)} title="Keep the icons as they are; new icons and Claude follow the style">
                New icons only
              </button>
            )}
            <button className="primary" disabled={!fields.length} onClick={() => apply(true)}>
              {iconsChange ? 'Apply to library' : 'Save style'}
            </button>
          </footer>
        )}
      </div>
    </dialog>
  )
}
