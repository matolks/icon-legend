import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Canvas, EMPTY, parseKey, type Selection, type Tool } from './Canvas'
import { ExportDialog } from './ExportDialog'
import { mapPoints } from './geometry'
import { connectSelection, Inspector } from './Inspector'
import { scaleShapes, uid, type Shape } from './model'
import { Home } from './Home'
import { Preview } from './Preview'
import { Glyph, ProofStrip } from './ProofStrip'
import { useEditor } from './store'

const TOOLS: { id: Tool; key: string; label: string; glyph: ReactNode }[] = [
  { id: 'select', key: 'V', label: 'Select', glyph: <path d="M5 3l14 8-6 2-3 6z" /> },
  { id: 'node', key: 'A', label: 'Edit points', glyph: <><path d="M5 19C5 10 10 5 19 5" /><rect x="3" y="17" width="4" height="4" /><rect x="17" y="3" width="4" height="4" /></> },
  { id: 'rect', key: 'R', label: 'Rectangle', glyph: <rect x="4" y="5" width="16" height="14" rx="2" /> },
  { id: 'ellipse', key: 'O', label: 'Ellipse', glyph: <circle cx="12" cy="12" r="8" /> },
  { id: 'triangle', key: 'T', label: 'Triangle', glyph: <path d="M12 4l8 15H4z" /> },
  { id: 'diamond', key: 'D', label: 'Diamond', glyph: <path d="M12 3l8 9-8 9-8-9z" /> },
  { id: 'polygon', key: 'Y', label: 'Polygon', glyph: <path d="M12 3.5l7.4 4.25v8.5L12 20.5l-7.4-4.25v-8.5z" /> },
  { id: 'star', key: 'S', label: 'Star', glyph: <path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z" /> },
  { id: 'line', key: 'L', label: 'Line', glyph: <path d="M5 19L19 5" /> },
  { id: 'pen', key: 'P', label: 'Pen', glyph: <><path d="M12 3l5 10-5 8-5-8z" /><path d="M12 3v8" /></> },
]

type View = 'home' | 'edit' | 'preview'

const VIEWS: { id: View; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'edit', label: 'Edit' },
  { id: 'preview', label: 'Preview' },
]

const STEPS = [
  { value: 1, label: '1 px' },
  { value: 0.5, label: '½ px' },
  { value: 0.25, label: '¼ px' },
  { value: 0, label: 'Off' },
]

export function App() {
  const ed = useEditor()
  const [tool, setTool] = useState<Tool>('select')
  const [sel, setSel] = useState<Selection>(EMPTY)
  const [step, setStep] = useState(0.5)
  const [message, setMessage] = useState('')
  const [exportOpen, setExportOpen] = useState(false)
  const [centerSnap, setCenterSnap] = useState(true)
  const [showGaps, setShowGaps] = useState(true)
  const [view, setView] = useState<View>('home')
  const [sides, setSides] = useState({ polygon: 6, star: 5 })
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const clip = useRef<{ shapes: Shape[]; iconId: string; size: number; pastes: number }>(undefined)

  const say = (m: string) => {
    setMessage(m)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(''), 4000)
  }

  useEffect(() => setSel(EMPTY), [ed.icon.id, ed.size])

  const open = (id: string) => {
    ed.setActiveId(id)
    const icon = ed.library.icons.find((i) => i.id === id)
    if (icon) ed.setSize(icon.source)
    setView('edit')
  }

  const newIcon = () => {
    ed.addIcon()
    setView('edit')
  }

  const selectAll = () => {
    setTool('select')
    setSel({ shapes: ed.shapes.map((s) => s.id), nodes: [] })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (exportOpen) return
      const t = e.target as HTMLElement
      if (t.matches('input:not([type=range]):not([type=checkbox]), textarea')) return
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && k === 'z') {
        e.preventDefault()
        if (e.shiftKey) ed.redo()
        else ed.undo()
        return
      }
      // Everything else edits the canvas, so it only applies in the editor.
      if (view !== 'edit') return
      if (mod && k === 'a') {
        e.preventDefault()
        selectAll()
        return
      }
      if (mod && (k === 'c' || k === 'x')) {
        if (!sel.shapes.length || window.getSelection()?.toString()) return
        e.preventDefault()
        clip.current = {
          shapes: ed.shapes.filter((s) => sel.shapes.includes(s.id)),
          iconId: ed.icon.id,
          size: ed.size,
          pastes: 0,
        }
        if (k === 'x') {
          ed.editShapes((all) => all.filter((s) => !sel.shapes.includes(s.id)))
          setSel(EMPTY)
          // A cut leaves nothing behind, so the first paste goes back in place.
          clip.current.pastes = -1
        }
        return
      }
      if (mod && k === 'v') {
        const c = clip.current
        if (!c) return
        e.preventDefault()
        // Pasting where the originals still sit nudges each copy so it is visible;
        // pasting into another icon or size keeps the original position.
        const here = c.iconId === ed.icon.id && c.size === ed.size
        c.pastes += 1
        const k2 = ed.size / c.size
        const off = here ? Math.max(0, c.pastes) : 0
        const copies = scaleShapes(c.shapes, k2).map((s) => ({
          ...mapPoints(s, (p) => ({ x: p.x + off, y: p.y + off })),
          id: uid(),
        }))
        setTool('select')
        ed.editShapes((all) => [...all, ...copies])
        setSel({ shapes: copies.map((s) => s.id), nodes: [] })
        return
      }
      if (mod && k === 'd') {
        e.preventDefault()
        if (!sel.shapes.length) return
        const copies = ed.shapes
          .filter((s) => sel.shapes.includes(s.id))
          .map((s) => ({ ...mapPoints(s, (p) => ({ x: p.x + 1, y: p.y + 1 })), id: uid() }))
        ed.editShapes((all) => [...all, ...copies])
        setSel({ shapes: copies.map((s) => s.id), nodes: [] })
        return
      }
      if (mod) return

      if (k === 'backspace' || k === 'delete') {
        e.preventDefault()
        if (sel.nodes.length) {
          const doomed = new Set(sel.nodes)
          ed.editShapes((all) =>
            all
              .map((s) => ({
                ...s,
                contours: s.contours
                  .map((c, ci) => ({ ...c, nodes: c.nodes.filter((_, ni) => !doomed.has(`${s.id}:${ci}:${ni}`)) }))
                  .filter((c) => c.nodes.length >= 2),
              }))
              .filter((s) => s.contours.length),
          )
          setSel({ shapes: sel.shapes, nodes: [] })
        } else if (sel.shapes.length) {
          ed.editShapes((all) => all.filter((s) => !sel.shapes.includes(s.id)))
          setSel(EMPTY)
        }
        return
      }
      if (k === 'j') {
        if (!connectSelection(ed, sel, setSel)) say('Select two open ends, or the open lines you want to connect.')
        return
      }
      if (k.startsWith('arrow') && sel.shapes.length) {
        e.preventDefault()
        const d = (step || 0.25) * (e.shiftKey ? 4 : 1)
        const dx = k === 'arrowleft' ? -d : k === 'arrowright' ? d : 0
        const dy = k === 'arrowup' ? -d : k === 'arrowdown' ? d : 0
        const mv = (x: { x: number; y: number }) => ({ x: x.x + dx, y: x.y + dy })
        if (sel.nodes.length) {
          const keys = sel.nodes.map(parseKey)
          ed.editShapes((all) =>
            all.map((s) => ({
              ...s,
              contours: s.contours.map((c, ci) => ({
                ...c,
                nodes: c.nodes.map((n, ni) =>
                  keys.some((r) => r.shape === s.id && r.c === ci && r.n === ni)
                    ? { ...n, ...mv(n), in: n.in && mv(n.in), out: n.out && mv(n.out) }
                    : n,
                ),
              })),
            })),
          )
        } else {
          ed.editShapes((all) => all.map((s) => (sel.shapes.includes(s.id) ? mapPoints(s, mv) : s)))
        }
        return
      }
      if (k === 'escape') {
        setSel(EMPTY)
        setTool('select')
        return
      }
      const found = TOOLS.find((x) => x.key.toLowerCase() === k)
      if (found) setTool(found.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className={view === 'edit' ? 'app' : 'app full'}>
      <header className="top">
        <span className="brand">Icon Legend</span>
        <nav className="views" aria-label="Views">
          {VIEWS.map((v) => (
            <button key={v.id} className={view === v.id ? 'view on' : 'view'} aria-current={view === v.id ? 'page' : undefined} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </nav>
        {view === 'edit' && (
          <input
            className="name"
            aria-label="Icon name"
            value={ed.icon.name}
            onFocus={ed.checkpoint}
            onChange={(e) => ed.rename(e.target.value)}
          />
        )}
        <div className="spacer" role="status" aria-live="polite">{message}</div>
        {view === 'edit' && (
          <>
            <label className="snap" title="Gently pull a moving selection to the center of the canvas. Hold ⌘ to ignore it.">
              <input type="checkbox" checked={centerSnap} onChange={(e) => setCenterSnap(e.target.checked)} />
              <span>Center</span>
            </label>
            <label className="snap" title="Show the space around a selection, to the nearest shape or the canvas edge.">
              <input type="checkbox" checked={showGaps} onChange={(e) => setShowGaps(e.target.checked)} />
              <span>Spacing</span>
            </label>
            <label className="snap">
              <span>Snap</span>
              <select value={step} onChange={(e) => setStep(Number(e.target.value))}>
                {STEPS.map((s) => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
            </label>
            <button onClick={ed.undo} title="Undo (⌘Z)">Undo</button>
            <button onClick={ed.redo} title="Redo (⇧⌘Z)">Redo</button>
          </>
        )}
        {view === 'home' && <button onClick={newIcon}>New icon</button>}
        <button className="primary" onClick={() => setExportOpen(true)}>Export</button>
      </header>

      {exportOpen && <ExportDialog ed={ed} onClose={() => setExportOpen(false)} />}

      {view === 'home' ? <Home ed={ed} onOpen={open} onNew={newIcon} /> : view === 'preview' ? <Preview ed={ed} onOpen={open} /> : <>
        <nav className="library" aria-label="Icons">
          <div className="lib-head">
            <h2>Icons</h2>
            <button onClick={ed.addIcon}>New</button>
          </div>
          <ul>
            {ed.library.icons.map((i) => (
              <li key={i.id} className={i.id === ed.icon.id ? 'on' : ''}>
                <button className="lib-item" onClick={() => ed.setActiveId(i.id)}>
                  <Glyph icon={i} size={i.source} display={24} />
                  <span>{i.name || 'Untitled'}</span>
                </button>
                <button className="lib-x" aria-label={`Delete ${i.name}`} onClick={() => ed.removeIcon(i.id)}>×</button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="tools" role="toolbar" aria-label="Tools">
          {TOOLS.map((t) => (
            <button
              key={t.id}
              className={tool === t.id ? 'tool on' : 'tool'}
              aria-pressed={tool === t.id}
              aria-label={`${t.label} (${t.key})`}
              title={`${t.label} (${t.key})`}
              onClick={() => setTool(t.id)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {t.glyph}
              </svg>
            </button>
          ))}
          {(tool === 'polygon' || tool === 'star') && (
            <label className="sides" title={tool === 'star' ? 'Points on the star' : 'Sides on the polygon'}>
              <span>{tool === 'star' ? 'Points' : 'Sides'}</span>
              <input
                type="number"
                min={tool === 'star' ? 4 : 3}
                max={16}
                value={sides[tool]}
                onChange={(e) => {
                  const n = Math.round(Number(e.target.value))
                  if (n >= 3 && n <= 16) setSides({ ...sides, [tool]: n })
                }}
              />
            </label>
          )}
        </div>

        <main className="stage">
          <Canvas ed={ed} tool={tool} setTool={setTool} sel={sel} setSel={setSel} step={step} centerSnap={centerSnap} showGaps={showGaps} sides={sides} />
        </main>

        <Inspector ed={ed} sel={sel} setSel={setSel} step={step} say={say} onSelectAll={selectAll} />
        <ProofStrip ed={ed} />
      </>}
    </div>
  )
}
