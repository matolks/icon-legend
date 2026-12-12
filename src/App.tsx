import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Canvas, EMPTY, parseKey, type Selection, type SelectMode, type SymGuide, type Tool } from './Canvas'
import { databaseReady, getSaved, loadSaved, saveIcons, statusOf, type SavedIcon } from './database'
import { DeleteDialog } from './DeleteDialog'
import { VariationDialog } from './VariationDialog'
import { TransferDialog, type TransferVerb } from './TransferDialog'
import { IconMenu, type IconMenuItem } from './IconMenu'
import { readClip, toSystem, writeClip } from './clipboard'
import { duplicates, type Incoming } from './core/transfer'
import { grouped } from './core/repeats'
import { isBlank } from './core/export'
import { endsVars } from './core/look'
import { ExportDialog } from './ExportDialog'
import { boundsOf, isAxisLine, mapPoints, removeSides, symAt, symCenter, type SymMode } from './core/geometry'
import { connectSelection, Inspector, type SymControls } from './Inspector'
import { liveLabel, relive, unpack } from './core/boolean'
import { scaleShapes, uid, type Icon, type Library, type Pt } from './core/model'
import { Home } from './Home'
import { ShapePicker } from './ShapePicker'
import { PRESETS, type Preset } from './core/shapes'
import { Preview } from './Preview'
import { isMainMode } from './SymPicker'
import { Glyph, ProofStrip } from './ProofStrip'
import { DEFAULT_ID, deleteLibrary, pullLibrary, setOpen, writeLibrary } from './libraries'
import { Libraries } from './LibrariesPage'
import { BACK_TO_SETTINGS, SettingsDialog, type SettingsSection } from './Settings'
import { Brand, SettingsButton, TopBar } from './TopBar'
import type { LibraryControls } from './LibraryMenu'
import { useEditor, type Editor } from './store'

const TOOLS: { id: Tool; key: string; label: string; glyph: ReactNode }[] = [
  { id: 'select', key: 'V', label: 'Select', glyph: <path d="M5 3l14 8-6 2-3 6z" /> },
  { id: 'node', key: 'A', label: 'Edit points', glyph: <><path d="M5 19C5 10 10 5 19 5" /><rect x="3" y="17" width="4" height="4" /><rect x="17" y="3" width="4" height="4" /></> },
  { id: 'rect', key: 'R', label: 'Rectangle', glyph: <rect x="4" y="5" width="16" height="14" rx="2" /> },
  { id: 'ellipse', key: 'O', label: 'Ellipse', glyph: <circle cx="12" cy="12" r="8" /> },
  { id: 'shape', key: 'S', label: 'Shapes: star, heart, polygon…', glyph: <path d="M12 3.5l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6-4.5-4.2 6.1-.7z" /> },
  { id: 'line', key: 'L', label: 'Line', glyph: <path d="M5 19L19 5" /> },
  { id: 'pen', key: 'P', label: 'Pen', glyph: <><path d="M12 3l5 10-5 8-5-8z" /><path d="M12 3v8" /></> },
]

type View = 'home' | 'edit' | 'preview'

const VIEWS: { id: View; label: string }[] = [
  { id: 'home', label: 'Icons' },
  { id: 'edit', label: 'Edit' },
  { id: 'preview', label: 'Preview' },
]

const STEPS = [
  { value: 1, label: '1', title: 'Snap to whole pixels' },
  { value: 0.5, label: '½', title: 'Snap to half pixels' },
  { value: 0.25, label: '¼', title: 'Snap to quarter pixels' },
  { value: 0, label: 'Off', title: 'No snapping' },
]

/** A 16 px line icon for the header. */
function HIcon({ d, solid }: { d: string; solid?: string }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {solid && <path d={solid} fill="currentColor" stroke="none" />}
      <path d={d} />
    </svg>
  )
}

/** An on/off button in the header's view options. */
function Toggle({ on, set, label, title, icon }: { on: boolean; set: (v: boolean) => void; label: string; title: string; icon: ReactNode }) {
  return (
    <button className={on ? 'hseg-btn on' : 'hseg-btn'} aria-pressed={on} title={title} onClick={() => set(!on)}>
      {icon}
      <span>{label}</span>
    </button>
  )
}

type Screen = { kind: 'libraries' } | { kind: 'library'; id: string }

/**
 * Libraries first; opening one shows its icons. Switching library remounts the whole editor
 * under the new id, so each keeps its own undo history and nothing leaks between them.
 */
export function App() {
  const [screen, setScreen] = useState<Screen>({ kind: 'libraries' })
  // Settings reloads the page after connecting; it opens again once the app is back.
  // false when closed, true when open, or the section to open at.
  const [settings, setSettings] = useState<boolean | SettingsSection>(() => {
    const back = !!sessionStorage.getItem(BACK_TO_SETTINGS)
    sessionStorage.removeItem(BACK_TO_SETTINGS)
    return back
  })
  // Deleting the open library waits until its editor has unmounted and saved for the last time.
  const doomed = useRef<string | null>(null)
  // Pulling into the open library waits the same way, or its editor's last save would undo it.
  const pulling = useRef<Library | null>(null)
  // Bumped after that delete, so the Libraries screen reads the list again without it.
  const [libsVersion, setLibsVersion] = useState(0)
  useEffect(() => {
    if (doomed.current && !(screen.kind === 'library' && screen.id === doomed.current)) {
      deleteLibrary(localStorage, doomed.current)
      setLibsVersion((v) => v + 1)
    }
    doomed.current = null
    const pull = pulling.current
    if (pull && !(screen.kind === 'library' && screen.id === pull.id)) {
      pulling.current = null
      pullLibrary(localStorage, pull)
      setScreen({ kind: 'library', id: setOpen(localStorage, pull.id!).open })
    }
  }, [screen])
  /** Open a library, first bringing in a database copy's missing icons when given one. */
  const openLibrary = (id: string, pull?: Library) => {
    if (pull && screen.kind === 'library' && screen.id === id) {
      pulling.current = pull
      setScreen({ kind: 'libraries' })
      return
    }
    if (pull) pullLibrary(localStorage, pull)
    setScreen({ kind: 'library', id: setOpen(localStorage, id).open })
  }
  const libraries: LibraryControls = {
    open: openLibrary,
    remove: (id) => {
      if (id === DEFAULT_ID) return
      if (screen.kind === 'library' && screen.id === id) {
        doomed.current = id
        setScreen({ kind: 'libraries' })
      } else deleteLibrary(localStorage, id)
    },
  }
  const openSettings = (section?: SettingsSection) => setSettings(section ?? true)
  return (
    <>
      {screen.kind === 'library' ? (
        <Studio key={screen.id} libraryId={screen.id} libraries={libraries} onLibraries={() => setScreen({ kind: 'libraries' })} onSettings={openSettings} />
      ) : (
        <div className="app full">
          <TopBar onSettings={openSettings} />
          <Libraries key={libsVersion} onOpen={openLibrary} onSettings={openSettings} />
        </div>
      )}
      {settings && <SettingsDialog onOpen={openLibrary} onClose={() => setSettings(false)} section={settings === true ? undefined : settings} />}
    </>
  )
}

function Studio({ libraryId, libraries, onLibraries, onSettings }: { libraryId: string; libraries: LibraryControls; onLibraries: () => void; onSettings: () => void }) {
  const root = useEditor(libraryId)
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const group = openGroup ? root.shapes.find((s) => s.id === openGroup && s.bool) : undefined
  // While a combined shape is open, the canvas, panel and shortcuts work on its pieces,
  // and every change to them works the result out again.
  const ed: Editor = group
    ? {
        ...root,
        shapes: group.bool!.children,
        editShapes: (fn, transient) =>
          root.editShapes((all) => all.flatMap((s) => (s.id === group.id && s.bool ? relive(s, fn(s.bool.children)) : [s])), transient),
      }
    : root
  const [tool, setTool] = useState<Tool>('select')
  const [sel, setSel] = useState<Selection>(EMPTY)
  const [step, setStep] = useState(0.5)
  const [message, setMessage] = useState('')
  const [exportOpen, setExportOpen] = useState(false)
  const [centerSnap, setCenterSnap] = useState(true)
  const [showGaps, setShowGaps] = useState(true)
  const [keylines, setKeylines] = useState(false)
  // One symmetry, shared by live Mirror and Make symmetric: left ↔ right, top ↕ bottom, a line
  // at another angle, or turns around a centre. `moreMode` is the last one picked beyond the
  // first two, so the third Mirror button brings it back.
  const [mirrorOn, setMirrorOn] = useState(false)
  const [symMode, setSymModeState] = useState<SymMode>({ kind: 'mirror', angle: 90 })
  const [moreMode, setMoreMode] = useState<SymMode>({ kind: 'mirror', angle: 45 })
  const setSymMode = (m: SymMode) => {
    setSymModeState(m)
    if (!isMainMode(m)) setMoreMode(m)
  }
  const [selectMode, setSelectMode] = useState<SelectMode>('rect')
  // Where the line or centre is, when typed or dragged for this selection, and the band when
  // only part of the shape is mirrored. Both reset when the selection changes.
  const [symTyped, setSymTyped] = useState<{ key: string; v: Pt } | null>(null)
  const [bandTyped, setBandTyped] = useState<{ key: string; v: [number, number] } | null>(null)
  const [partOnly, setPartOnly] = useState(false)
  const [symPreview, setSymPreview] = useState<'low' | 'high' | null>(null)
  const [symOpen, setSymOpen] = useState(false)
  // The mirror line only sits on the canvas when asked for (remembered), or while a mirror button is pointed at.
  const [showSymLine, setShowSymLineState] = useState(() => localStorage.getItem('icon-legend.symLine') === '1')
  const setShowSymLine = (v: boolean) => {
    setShowSymLineState(v)
    try {
      localStorage.setItem('icon-legend.symLine', v ? '1' : '0')
    } catch {
      /* storage blocked: it just won't be remembered */
    }
  }
  /** The icon waiting on the delete confirmation, and a counter that tells Home to re-check the database. */
  const [deleting, setDeleting] = useState<string | null>(null)
  const [varying, setVarying] = useState<string | null>(null)
  const [dbVersion, setDbVersion] = useState(0)
  // The stored copy of the icon being edited: undefined while unknown, null when it isn't stored.
  const [savedRow, setSavedRow] = useState<SavedIcon | null | undefined>(undefined)
  const [dbBusy, setDbBusy] = useState(false)
  // A short "Saved to database" after a save, so the click has an answer.
  const [justSaved, setJustSaved] = useState(false)
  useEffect(() => {
    if (!justSaved) return
    const t = setTimeout(() => setJustSaved(false), 2600)
    return () => clearTimeout(t)
  }, [justSaved])
  const [view, setView] = useState<View>('home')
  const [preset, setPreset] = useState<Preset>(PRESETS[3])
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** Icons on their way into another library: a paste from elsewhere, or Copy/Move to library. */
  const [transfer, setTransfer] = useState<{ incoming: Incoming; target?: Library; verb: TransferVerb; moveId?: string } | null>(null)

  const say = (m: string) => {
    setMessage(m)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(''), 4000)
  }

  const fromHere = () => ({ id: libraryId, name: root.library.name || 'My icons', style: root.library.style })
  /** Put icons on the app's clipboard, and on the system one as SVG. */
  const copyIcons = (icons: Icon[]) => {
    const c = { kind: 'icons' as const, icons, from: fromHere() }
    writeClip(c)
    toSystem(c)
    say(`Copied ${icons.length === 1 ? icons[0].name || 'Untitled' : `${icons.length} icons`}. Paste it into any library with ⌘V.`)
  }
  /** Icons that came through the transfer dialog land here or in the library picked. */
  const landed = (icons: Icon[], target: Library) => {
    const t = transfer
    setTransfer(null)
    if (!t) return
    const what = icons.length === 1 ? icons[0].name || 'Untitled' : `${icons.length} icons`
    if (target.id === libraryId || !target.id) {
      root.addPasted(icons)
      say(`Pasted ${what} into ${target.name || 'My icons'}.`)
      return
    }
    // The other library isn't open, so it is written straight to its store. A brand-new one
    // holds a single blank icon, which the arrivals replace.
    const kept = target.icons.length === 1 && isBlank(target.icons[0]) ? [] : target.icons
    writeLibrary(localStorage, { ...target, icons: [...icons, ...kept] })
    if (t.moveId && root.library.icons.some((i) => i.id === t.moveId)) {
      root.removeIcon(t.moveId)
      say(`Moved ${what} to ${target.name}. ⌘Z brings it back here; the copy there stays.`)
    } else say(`Copied ${what} to ${target.name}.`)
  }
  const menuFor = (i: Icon): IconMenuItem[] => [
    { label: 'Copy', keys: '⌘C', onClick: () => copyIcons([i]) },
    { label: 'Copy to library…', onClick: () => setTransfer({ incoming: { icons: [i], from: fromHere() }, verb: 'Copy' }) },
    { label: 'Move to library…', onClick: () => setTransfer({ incoming: { icons: [i], from: fromHere() }, verb: 'Move', moveId: i.id }) },
    { label: 'Make variation…', title: 'Like off or filled, grouped under this one', onClick: () => setVarying(i.id) },
    { label: 'Delete…', danger: true, onClick: () => setDeleting(i.id) },
  ]

  // Keep the open icon in sight in the side list, e.g. after New adds one at the bottom.
  const libRef = useRef<HTMLElement>(null)
  useEffect(() => {
    libRef.current?.querySelector('li.on')?.scrollIntoView({ block: 'nearest' })
  }, [ed.icon.id, view])

  useEffect(() => {
    setSel(EMPTY)
    setOpenGroup(null)
  }, [ed.icon.id, ed.size])

  // The combination can disappear under us: undo, or deleting down to one piece.
  useEffect(() => {
    if (openGroup && !group) {
      setOpenGroup(null)
      setSel(EMPTY)
    }
  }, [openGroup, group])

  useEffect(() => {
    if (!databaseReady) return
    let live = true
    setSavedRow(undefined)
    getSaved(root.icon.id)
      .then((row) => live && setSavedRow(row))
      .catch(() => live && setSavedRow(undefined))
    return () => {
      live = false
    }
  }, [root.icon.id, dbVersion])
  const dbState = savedRow === undefined ? null : savedRow === null ? 'new' : statusOf(root.icon, savedRow, root.library.style)

  /** Store the icon being edited, replacing the saved copy if there is one. */
  const saveOver = async () => {
    setDbBusy(true)
    try {
      await saveIcons([root.icon], root.library)
      setDbVersion((v) => v + 1)
      setJustSaved(true)
    } catch (e) {
      say(`Not saved: ${(e as Error).message}`)
    } finally {
      setDbBusy(false)
    }
  }

  /** Bring back the version saved in the database. ⌘Z returns to the edits. */
  const revert = async () => {
    setDbBusy(true)
    try {
      const saved = await loadSaved(root.icon.id)
      if (!saved) return say('There is no saved version to go back to.')
      root.replaceIcon(saved)
      setSel(EMPTY)
      say('Back to the saved version. ⌘Z brings your edits back.')
    } catch (e) {
      say(`Couldn’t load the saved version: ${(e as Error).message}`)
    } finally {
      setDbBusy(false)
    }
  }

  const enterGroup = (id: string) => {
    // Combinations nested before pieces were unpacked: lay them out flat so each shape can move.
    const g = root.shapes.find((x) => x.id === id)
    if (g?.bool && unpack(g.bool.children, g.bool.op).length !== g.bool.children.length) {
      root.editShapes((all) => all.flatMap((x) => (x.id === id && x.bool ? relive(x, x.bool.children) : [x])), true)
    }
    setOpenGroup(id)
    setTool('select')
    setSel(EMPTY)
  }

  const exitGroup = () => {
    if (openGroup) setSel({ shapes: [openGroup], nodes: [] })
    setOpenGroup(null)
  }

  /** Open an icon in the editor, at one of its drawings when `size` is given (the preview does). */
  const open = (id: string, size?: number) => {
    ed.setActiveId(id)
    const icon = ed.library.icons.find((i) => i.id === id)
    if (icon) ed.setSize(size !== undefined && icon.variants[size] ? size : icon.source)
    setView('edit')
  }

  const newIcon = () => {
    ed.addIcon()
    setView('edit')
  }

  const selectAll = () => {
    setTool('select')
    setSel({ shapes: ed.shapes.filter((s) => !s.locked && !s.hidden).map((s) => s.id), nodes: [] })
  }

  const symSelected = ed.shapes.filter((x) => sel.shapes.includes(x.id))
  const symBox = boundsOf(symSelected)
  const symKey = `${ed.icon.id}|${ed.size}|${sel.shapes.join(',')}`
  const symGuessed = symTyped?.key !== symKey
  const symPoint = !symGuessed ? symTyped!.v : symCenter(symSelected, ed.size)
  const sym = symAt(symMode, symPoint)
  // Upright and level lines have a band; a part of a slanted line or of a turn doesn't.
  const axisLine = symMode.kind === 'mirror' && isAxisLine(symMode.angle)
  const upright = symMode.kind === 'mirror' && symMode.angle === 90
  // Only part starts with the first half along the line: the top when mirroring left ↔ right.
  const band: [number, number] | null = !partOnly || !symBox || !axisLine
    ? null
    : bandTyped?.key === symKey
      ? bandTyped.v
      : upright
        ? [symBox.y, symBox.y + symBox.h / 2]
        : [symBox.x, symBox.x + symBox.w / 2]
  const setSymPoint = (v: Pt) => setSymTyped({ key: symKey, v })
  const symControls: SymControls = {
    mode: symMode,
    setMode: setSymMode,
    moreMode,
    sym,
    guessed: symGuessed,
    setPoint: setSymPoint,
    band,
    partOnly,
    setPartOnly,
    setBand: (v) => setBandTyped({ key: symKey, v }),
    setPreview: setSymPreview,
    setOpen: setSymOpen,
    showLine: showSymLine,
    setShowLine: setShowSymLine,
    mirrorOn,
    setMirrorOn: (on) => {
      setMirrorOn(on)
      if (on && tool !== 'node') setTool('node')
    },
  }
  const symGuide: SymGuide | null =
    symOpen && (showSymLine || symPreview) && symSelected.length && !sel.nodes.length
      ? { sym, band, preview: symPreview, setPoint: setSymPoint, setBand: symControls.setBand }
      : null


  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (exportOpen || transfer || document.querySelector('dialog[open]')) return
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
      // Copy and paste work in every view and across libraries: the clipboard lives outside this library.
      if (mod && (k === 'c' || k === 'x')) {
        if (window.getSelection()?.toString()) return
        if (view === 'edit' && sel.shapes.length) {
          e.preventDefault()
          const shapes = ed.shapes.filter((s) => sel.shapes.includes(s.id))
          const c = { kind: 'shapes' as const, shapes, iconId: ed.icon.id, libraryId, size: ed.size, strokeWidth: ed.variant.strokeWidth, style: ed.library.style, pastes: 0 }
          if (k === 'x') {
            ed.editShapes((all) => all.filter((s) => !sel.shapes.includes(s.id)))
            setSel(EMPTY)
            // A cut leaves nothing behind, so the first paste goes back in place.
            c.pastes = -1
          }
          writeClip(c)
          toSystem(c)
          return
        }
        if (k === 'x') return
        e.preventDefault()
        copyIcons([ed.icon])
        return
      }
      if (mod && k === 'v') {
        const c = readClip()
        if (!c) return
        e.preventDefault()
        if (c.kind === 'icons') {
          if (c.from.id === libraryId) {
            const copies = duplicates(c.icons, ed.library)
            ed.addPasted(copies)
            say(copies.length === 1 ? `Pasted ${copies[0].name}.` : `Pasted ${copies.length} icons.`)
          } else setTransfer({ incoming: c, target: { ...ed.library, id: libraryId }, verb: 'Paste' })
          return
        }
        if (view !== 'edit') {
          // Shapes pasted outside the editor become a new icon.
          ed.addIconWith('Pasted shapes', c.size, c.shapes.map((s) => ({ ...s, id: uid() })))
          setView('edit')
          say('Pasted the shapes as a new icon.')
          return
        }
        // Pasting where the originals still sit nudges each copy so it is visible;
        // pasting into another icon, size or library keeps the original position.
        const here = c.libraryId === libraryId && c.iconId === ed.icon.id && c.size === ed.size
        c.pastes += 1
        writeClip(c)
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
      // Everything else edits the canvas, so it only applies in the editor.
      if (view !== 'edit') return
      if (mod && k === 'a') {
        e.preventDefault()
        selectAll()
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
        if (sel.segs?.length) {
          ed.editShapes((all) => removeSides(all, sel.segs!))
          setSel({ shapes: sel.shapes, nodes: [] })
        } else if (sel.nodes.length) {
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
        if (openGroup) {
          exitGroup()
          return
        }
        setSel(EMPTY)
        setTool('select')
        return
      }
      if (k === 'q') {
        setTool('select')
        setSelectMode(selectMode === 'lasso' ? 'rect' : 'lasso')
        return
      }
      const found = TOOLS.find((x) => x.key.toLowerCase() === k)
      if (found) setTool(found.id)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className={view === 'edit' ? 'app' : 'app full'} style={endsVars(ed.library.style) as CSSProperties}>
      <header className="top">
        <Brand />
        <nav className="views" aria-label="Views">
          <button className="view back" onClick={onLibraries} title="All libraries">
            ‹ Libraries
          </button>
          {VIEWS.map((v) => (
            <button key={v.id} className={view === v.id ? 'view on' : 'view'} aria-current={view === v.id ? 'page' : undefined} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </nav>
        {view === 'edit' && (
          <label className="name-wrap" title="Rename this icon">
            <input
              className="name"
              aria-label="Icon name"
              placeholder="Untitled"
              spellCheck={false}
              value={ed.icon.name}
              size={Math.max(8, Math.min(28, (ed.icon.name || 'Untitled').length + 1))}
              onFocus={ed.checkpoint}
              onChange={(e) => ed.rename(e.target.value)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === 'Escape') && (e.target as HTMLInputElement).blur()}
            />
            <svg className="name-pen" viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M10.5 2.5l3 3L6 13H3v-3z" />
            </svg>
          </label>
        )}
        {view === 'edit' && dbState && !(dbState === 'new' && isBlank(root.icon)) && (
          <span className={`db-pill ${dbState}`} role="status">
            {dbState === 'saved' && (
              <span className={justSaved ? 'db-quiet saved just' : 'db-quiet saved'} title="The copy in the database matches this one">
                {justSaved ? 'Saved to database' : 'In database'}
              </span>
            )}
            {dbState === 'changed' && (
              <>
                <span className="db-quiet changed" title="Edited since it was last saved to the database">
                  Not synced
                </span>
                <button className="db-ghost" disabled={dbBusy} title="Replace the copy in the database with this one" onClick={saveOver}>
                  {dbBusy ? 'Syncing…' : 'Sync'}
                </button>
                <button className="db-ghost" disabled={dbBusy} title="Go back to the version in the database (⌘Z undoes it)" onClick={revert}>
                  Revert
                </button>
              </>
            )}
            {dbState === 'new' && (
              <button className="db-ghost" disabled={dbBusy} title="Store this icon in the database" onClick={saveOver}>
                {dbBusy ? 'Adding…' : 'Add to database'}
              </button>
            )}
          </span>
        )}
        <div className="spacer" role="status" aria-live="polite">
          {message && <span className="toast">{message}</span>}
        </div>
        {view === 'edit' && (
          <>
            <div className="hseg" role="group" aria-label="History">
              <button className="hseg-btn icon" onClick={ed.undo} disabled={!ed.canUndo} title="Undo (⌘Z)" aria-label="Undo">
                <HIcon d="M5.5 3.5L2.5 6.5l3 3M2.5 6.5h7a4 4 0 0 1 0 8H7" />
              </button>
              <button className="hseg-btn icon" onClick={ed.redo} disabled={!ed.canRedo} title="Redo (⇧⌘Z)" aria-label="Redo">
                <HIcon d="M10.5 3.5l3 3-3 3M13.5 6.5h-7a4 4 0 0 0 0 8H9" />
              </button>
            </div>
          </>
        )}
        <SettingsButton onClick={() => onSettings()} />
        <button className="export-btn" onClick={() => setExportOpen(true)}>
          <HIcon d="M8 2.5v8M4.5 7L8 10.5 11.5 7M2.5 13.5h11" />
          Export
        </button>
      </header>

      {exportOpen && (
        <ExportDialog
          ed={ed}
          onClose={() => {
            setExportOpen(false)
            setDbVersion((v) => v + 1)
          }}
        />
      )}
      {deleting && root.library.icons.some((i) => i.id === deleting) && (
        <DeleteDialog
          icon={root.library.icons.find((i) => i.id === deleting)!}
          onCancel={() => setDeleting(null)}
          onDeleted={(fromDatabase) => {
            root.removeIcon(deleting)
            setDeleting(null)
            if (fromDatabase) setDbVersion((v) => v + 1)
            say(fromDatabase ? 'Deleted, here and from the database.' : 'Deleted. ⌘Z brings it back.')
          }}
        />
      )}

      {transfer && <TransferDialog incoming={transfer.incoming} target={transfer.target} verb={transfer.verb} onDone={landed} onClose={() => setTransfer(null)} />}
      {varying && ed.library.icons.some((i) => i.id === varying) && <VariationDialog ed={ed} icon={ed.library.icons.find((i) => i.id === varying)!} say={say} onClose={() => setVarying(null)} />}
      {view === 'home' ? <Home ed={ed} libraries={libraries} onOpen={open} onNew={newIcon} onDelete={setDeleting} iconMenu={(i) => <IconMenu name={i.name || 'Untitled'} items={menuFor(i)} className="home-more" />} dbVersion={dbVersion} /> : view === 'preview' ? <Preview ed={ed} onOpen={open} /> : <>
        <nav className="library" aria-label="Icons" ref={libRef}>
          <div className="lib-head">
            <h2>Icons</h2>
            <button onClick={ed.addIcon}>New</button>
          </div>
          <ul>
            {grouped(ed.library.icons, ed.library).map((i) => (
              <li key={i.id} className={[i.id === ed.icon.id ? 'on' : '', i.variantOf && i.variantOf !== i.id && ed.library.icons.some((x) => x.id === i.variantOf) ? 'variant' : ''].filter(Boolean).join(' ') || undefined}>
                <button className="lib-item" onClick={() => ed.setActiveId(i.id)}>
                  <Glyph icon={i} size={i.source} display={24} />
                  <span>{i.name || 'Untitled'}</span>
                </button>
                <IconMenu name={i.name || 'Untitled'} items={menuFor(i)} className="lib-x" />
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
          {(tool === 'select' || tool === 'node') && (
            <div className="pick-mode" role="radiogroup" aria-label="Drag to select with">
              <button
                role="radio"
                aria-checked={selectMode === 'rect'}
                className={selectMode === 'rect' ? 'on' : ''}
                title="Drag a rectangle to select (Q switches). Shift-drag adds, Alt-drag takes away."
                onClick={() => setSelectMode('rect')}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.6" aria-hidden="true">
                  <rect x="2.5" y="3.5" width="11" height="9" rx="1" />
                </svg>
              </button>
              <button
                role="radio"
                aria-checked={selectMode === 'lasso'}
                className={selectMode === 'lasso' ? 'on' : ''}
                title="Lasso: draw round what you want to select (Q switches). Shift-drag adds, Alt-drag takes away."
                onClick={() => setSelectMode('lasso')}
              >
                <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeDasharray="2 1.6" aria-hidden="true">
                  <path d="M4 11.5C1.5 9.5 2 4 8 3.5s7 4 4 6.5-6 1-6 1" />
                </svg>
              </button>
            </div>
          )}
          {tool === 'shape' && <ShapePicker preset={preset} setPreset={setPreset} />}
        </div>

        <main className="stage">
        {!group && root.size !== root.icon.source && (
          <div className={root.variant.shapes ? 'size-note own' : 'size-note'} role="status">
            {root.variant.shapes ? (
              <>
                <span>
                  <b>{root.size} px</b> has its own drawing. The {root.icon.source} px stays as it is.
                </span>
                <button title={`Throw away this drawing and copy the ${root.icon.source} px again`} onClick={() => root.followSource()}>
                  Copy {root.icon.source} px again
                </button>
              </>
            ) : (
              <span>
                Copying <b>{root.icon.source} px</b>. Edit here and {root.size} px gets its own drawing; the {root.icon.source} px won't change.
              </span>
            )}
          </div>
        )}
        {group && (
          <div className="group-bar" role="status">
            <span>
              Editing the pieces of a <b>{liveLabel(group.bool!)}</b>. Move or reshape them and the result updates.
            </span>
            <button className="primary" onClick={exitGroup}>Done</button>
          </div>
        )}
          <Canvas ed={ed} tool={tool} setTool={setTool} sel={sel} setSel={setSel} step={step} centerSnap={centerSnap} showGaps={showGaps} preset={preset} ink={root.shapes} inGroup={!!group} keylines={keylines} mirror={mirrorOn ? { sym, guessed: symGuessed } : null} setSymPoint={setSymPoint} sym={symGuide} selectMode={selectMode} onEnterGroup={enterGroup} onExitGroup={exitGroup} />
          <div className="stage-bar" role="toolbar" aria-label="Canvas">
              <div className="hseg" role="group" aria-label="Guides">
                <Toggle
                  on={centerSnap}
                  set={setCenterSnap}
                  label="Center"
                  title="Gently pull a moving selection to the center of the canvas. Hold ⌘ to ignore it."
                  icon={<HIcon d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3" solid="M8 6a2 2 0 1 1 0 4a2 2 0 1 1 0-4z" />}
                />
                <Toggle
                  on={keylines}
                  set={setKeylines}
                  label="Keylines"
                  title="Draw Material's keyline shapes: circle, square and the two rectangles that look the same size"
                  icon={<HIcon d="M2.5 2.5h11v11h-11zM8 3a5 5 0 1 1 0 10a5 5 0 1 1 0-10z" />}
                />
                <Toggle
                  on={showGaps}
                  set={setShowGaps}
                  label="Spacing"
                  title="Show the space around a selection, to the nearest shape or the canvas edge."
                  icon={<HIcon d="M2 3v10M14 3v10M4.5 8h7M6 6.5L4.5 8 6 9.5M10 6.5l1.5 1.5L10 9.5" />}
                />
              </div>
              <div className="hseg" role="radiogroup" aria-label="Snap to grid">
                <span className="hseg-label">Snap</span>
                {STEPS.map((st) => (
                  <button key={st.value} role="radio" aria-checked={step === st.value} className={step === st.value ? 'hseg-btn on' : 'hseg-btn'} title={st.title} onClick={() => setStep(st.value)}>
                    {st.label}
                  </button>
                ))}
              </div>
          </div>
        </main>

        <Inspector ed={ed} sel={sel} setSel={setSel} step={step} say={say} sym={symControls} onEnterGroup={enterGroup} />
        <ProofStrip ed={ed} />
      </>}
    </div>
  )
}
