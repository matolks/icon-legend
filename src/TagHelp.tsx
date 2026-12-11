import { useRef, useState } from 'react'
import { AgentError, askTags, usageText, type TagAnswer } from './agentClient'
import { planSize, type TagPlan } from './core/tags'
import type { Icon } from './core/model'
import type { Editor } from './store'

type Row = { key: string; label: string; detail?: string; keep: boolean }

/**
 * Ask Claude to suggest tags for untagged icons, or to tidy the tag list once. The answer is a
 * list to tick through; only the ticked changes are applied, as one undo step.
 */
export function TagHelp({ ed, shown }: { ed: Editor; shown: Icon[] }) {
  const [busy, setBusy] = useState<'suggest' | 'tidy' | null>(null)
  const [answer, setAnswer] = useState<TagAnswer | null>(null)
  const [rows, setRows] = useState<Row[]>([])
  const [error, setError] = useState('')
  const stop = useRef<AbortController | null>(null)

  const untagged = shown.filter((i) => !i.tags?.length)
  const hasTags = ed.library.icons.some((i) => i.tags?.length)
  const name = (id: string) => ed.library.icons.find((i) => i.id === id)?.name || 'Untitled'

  const ask = async (mode: 'suggest' | 'tidy') => {
    setBusy(mode)
    setError('')
    setAnswer(null)
    stop.current = new AbortController()
    try {
      const icons = ed.library.icons.map((i) => ({ id: i.id, name: i.name, tags: i.tags }))
      const a = await askTags({ icons, mode, ids: mode === 'suggest' ? untagged.map((i) => i.id) : undefined }, stop.current.signal)
      const p = a.plan
      setAnswer(a)
      setRows([
        ...(p.renames ?? []).map((r) => ({ key: `r:${r.from}`, label: `${r.from} → ${r.to}`, detail: r.why, keep: true })),
        ...(p.removes ?? []).map((r) => ({ key: `x:${r.tag}`, label: `Remove ${r.tag}`, detail: r.why, keep: true })),
        ...(p.adds ?? []).map((a) => ({ key: `a:${a.id}`, label: name(a.id), detail: `+ ${a.tags.join(', ')}`, keep: true })),
      ])
      if (!planSize(p)) setError(a.note || 'Nothing to change.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(e instanceof AgentError ? e.message : `That didn’t work: ${(e as Error).message}`)
    } finally {
      setBusy(null)
    }
  }

  const apply = () => {
    if (!answer) return
    const kept = new Set(rows.filter((r) => r.keep).map((r) => r.key))
    const p = answer.plan
    const plan: TagPlan = {
      renames: p.renames?.filter((r) => kept.has(`r:${r.from}`)),
      removes: p.removes?.filter((r) => kept.has(`x:${r.tag}`)),
      adds: p.adds?.filter((a) => kept.has(`a:${a.id}`)),
    }
    ed.applyTagPlan(plan)
    setAnswer(null)
  }

  return (
    <div className="tag-help">
      <div className="tag-help-buttons">
        <button disabled={!!busy || !untagged.length} title={untagged.length ? `Suggest tags for the ${untagged.length} untagged icons shown` : 'Every icon shown has tags'} onClick={() => ask('suggest')}>
          {busy === 'suggest' ? 'Suggesting…' : `Suggest tags${untagged.length ? ` (${untagged.length})` : ''}`}
        </button>
        <button disabled={!!busy || !hasTags} title="Find misspelt, plural and duplicate tags and propose merging them" onClick={() => ask('tidy')}>
          {busy === 'tidy' ? 'Tidying…' : 'Tidy tags'}
        </button>
        {busy && <button onClick={() => stop.current?.abort()}>Stop</button>}
      </div>
      {error && <p className="hint">{error}</p>}
      {answer && rows.length > 0 && (
        <div className="tag-review" role="group" aria-label="Proposed tag changes">
          {answer.note && <p className="tag-note">{answer.note}</p>}
          <ul>
            {rows.map((r, n) => (
              <li key={r.key}>
                <label>
                  <input type="checkbox" checked={r.keep} onChange={() => setRows(rows.map((x, j) => (j === n ? { ...x, keep: !x.keep } : x)))} />
                  <b>{r.label}</b>
                  {r.detail && <span>{r.detail}</span>}
                </label>
              </li>
            ))}
          </ul>
          <div className="tag-review-foot">
            <small>{usageText(answer.usage)}</small>
            <button onClick={() => setAnswer(null)}>Discard</button>
            <button className="primary" disabled={!rows.some((r) => r.keep)} onClick={apply}>
              Apply {rows.filter((r) => r.keep).length}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
