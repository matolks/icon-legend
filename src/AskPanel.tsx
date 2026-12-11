import { useEffect, useRef, useState } from 'react'
import { askEdit, AgentError, health, usageText, type Draft } from './agentClient'
import type { Selection } from './Canvas'
import type { Shape } from './core/model'
import { notesHint } from './core/look'
import { Panel } from './Panel'
import type { Editor } from './store'
import { Thumb } from './Thumb'

/**
 * Ask Claude to change the selection (or the whole icon). The manual tools above stay the
 * default; this only runs when you press Ask, and nothing changes until you press Use it,
 * which lands as a single undo step.
 */
export function AskPanel({ ed, sel, setSel, say }: { ed: Editor; sel: Selection; setSel: (s: Selection) => void; say: (m: string) => void }) {
  const [prompt, setPrompt] = useState('')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState('')
  const [setup, setSetup] = useState<string | null>(null)
  const base = useRef<{ shapes: Shape[]; iconId: string; size: number } | null>(null)
  const abort = useRef<AbortController | null>(null)

  const { size, shapes, icon, variant } = ed
  const target = sel.shapes.length ? `${sel.shapes.length === 1 ? 'the selected shape' : `${sel.shapes.length} selected shapes`}` : 'the whole icon'

  // Say up front if the helper isn't set up, instead of after someone types an ask.
  useEffect(() => {
    health()
      .then((h) => setSetup(h.ready ? null : (h.why ?? 'The helper is running but not set up.')))
      .catch((e: Error) => setSetup(e.message))
  }, [])

  // A draft belongs to the drawing it was made from; switching icon or size drops it.
  useEffect(() => {
    abort.current?.abort()
    setDraft(null)
    setBusy(false)
  }, [icon.id, size])

  const run = async () => {
    const text = prompt.trim()
    if (!text || busy) return
    setBusy(true)
    setError('')
    setDraft(null)
    base.current = { shapes, iconId: icon.id, size }
    const notes = notesHint(ed.library.style)
    abort.current = new AbortController()
    try {
      const d = await askEdit({ shapes, size, strokeWidth: variant.strokeWidth, selection: sel.shapes, prompt: notes ? `${text}\n\n(${notes})` : text }, abort.current.signal)
      setDraft(d)
      setSetup(null)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      setError(e instanceof AgentError ? e.message : 'Something went wrong talking to the helper.')
    } finally {
      setBusy(false)
    }
  }

  const accept = () => {
    if (!draft || !base.current) return
    if (base.current.iconId !== icon.id || base.current.size !== size || base.current.shapes !== shapes) {
      setError('The drawing changed while Claude was working. Ask again to use the new version.')
      return
    }
    ed.editShapes(() => draft.shapes)
    const ids = new Set(draft.shapes.map((s) => s.id))
    setSel({ shapes: sel.shapes.filter((id) => ids.has(id)), nodes: [] })
    say(draft.note || 'Applied Claude’s change.')
    setDraft(null)
    setPrompt('')
  }

  const problems = draft ? [...draft.errors, ...draft.findings.filter((f) => f.level === 'error').map((f) => f.message)] : []
  const warnings = draft ? draft.findings.filter((f) => f.level === 'warn').map((f) => f.message) : []

  return (
    <Panel id="ask" title="Ask Claude" meta={sel.shapes.length ? 'Selection' : 'Whole icon'}>
      <div className="ask">
        <textarea
          className="ask-input"
          rows={2}
          value={prompt}
          placeholder={`Change ${target}… e.g. “round the top corners”`}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) run()
          }}
          disabled={busy}
        />
        <div className="row end">
          {busy ? (
            <>
              <span className="hint">Working…</span>
              <button onClick={() => abort.current?.abort()}>Stop</button>
            </>
          ) : (
            <button className="primary" onClick={run} disabled={!prompt.trim()} title="Ctrl or ⌘ + Enter">
              Ask
            </button>
          )}
        </div>
        {setup && !draft && !busy && <p className="hint">{setup}</p>}
        {error && <p className="hint warn">{error}</p>}
        {draft && (
          <div className="ask-draft">
            <div className="ask-compare">
              <figure>
                <Thumb shapes={base.current?.shapes ?? shapes} size={size} strokeWidth={variant.strokeWidth} label="Before" />
                <figcaption>Before</figcaption>
              </figure>
              <figure>
                <Thumb shapes={draft.shapes} size={size} strokeWidth={variant.strokeWidth} label="After" />
                <figcaption>After</figcaption>
              </figure>
            </div>
            {draft.note && <p className="ask-note">{draft.note}</p>}
            {problems.map((p) => (
              <p key={p} className="hint warn">{p}</p>
            ))}
            {warnings.map((p) => (
              <p key={p} className="hint">{p}</p>
            ))}
            <div className="row end">
              <span className="hint ask-usage" title="Tokens used for this ask">{usageText(draft.usage)}</span>
              <button onClick={() => setDraft(null)}>Discard</button>
              <button className="primary" onClick={accept}>Use it</button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}
