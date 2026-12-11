import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { isBlank } from './core/export'
import { atSize, endsVars, lookOfLibrary, mergeLook, restyleLibrary, type LookField } from './core/look'
import { shapesFor, styleSizes, styleStroke, type Icon, type LibraryStyle } from './core/model'
import type { Editor } from './store'
import { Thumb } from './Thumb'
import { UsageFields } from './UsageFields'

const SAMPLE = 12

type Choice<T> = { value: T | undefined; label: string }
function Seg<T extends string>({ label, value, choices, onPick }: { label: string; value: T | undefined; choices: Choice<T>[]; onPick: (v: T | undefined) => void }) {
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

  const fields = [...touched]
  const merged = useMemo(() => mergeLook(lib.style, draft, fields), [lib.style, draft, touched])
  const whole = useMemo(() => restyleLibrary(lib, merged, fields), [lib, merged])
  const flagged = new Set(whole.check.map((c) => c.id))
  const notes = new Map(whole.check.map((c) => [c.id, c.notes]))
  const after = new Map(whole.icons.map((i) => [i.id, i]))
  const sample = useMemo(() => {
    const drawn = lib.icons.filter((i) => !isBlank(i))
    return [...drawn.filter((i) => flagged.has(i.id)), ...drawn.filter((i) => !flagged.has(i.id))].slice(0, SAMPLE)
  }, [lib.icons, whole])
  const iconsChange = fields.some((f) => f !== 'detail' && f !== 'ends' && f !== 'joins')

  const apply = (icons: boolean) => setDone(ed.restyle(draft, fields, icons))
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
                <span>Before and after</span>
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
                      </span>
                      <small>{icon.name}</small>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">No icons yet. The style still guides new ones.</p>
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
