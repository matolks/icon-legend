import { useCallback, useEffect, useRef, useState } from 'react'
import type { Theme } from './core/theme'
import type { Usage } from './core/usage'
import { copySize, newIcon, shapesFor, styleSizes, styleStroke, uid, withShapes, withStroke, withStyleSizes, type Icon, type Library, type LibraryStyle, type Shape } from './core/model'
import { mergeLook, restyleIcon, restyleLibrary, type LookField } from './core/look'
import { syncGen } from './core/shapes'
import { applyTagPlan as planOnto, type TagPlan } from './core/tags'
import { mergeLibraries } from './core/libraryFile'
import { readLibrary, writeLibrary } from './libraries'

const syncDeep = (s: Shape): Shape => {
  const g = syncGen(s)
  return g.bool ? { ...g, bool: { ...g.bool, children: g.bool.children.map(syncDeep) } } : g
}

/**
 * A live combination whose outline was edited directly (points, corners) no longer matches
 * its pieces, so it becomes a plain path. Moves and resizes change the pieces too, so they
 * keep it live.
 */
function syncBool(s: Shape, before: Map<string, Shape>): Shape {
  const was = before.get(s.id)
  if (!s.bool || !was || was.bool !== s.bool || was.contours === s.contours) return s
  const { bool: _pieces, ...plain } = s
  return plain
}

/**
 * The open library and everything that edits it. Mount one per library (key it by id), so
 * switching libraries starts a clean undo history.
 */
export function useEditor(libraryId: string) {
  const [library, setLibrary] = useState<Library>(() => readLibrary(localStorage, libraryId))
  const [activeId, setActiveId] = useState(library.icons[0].id)
  const [requestedSize, setSize] = useState(() => library.icons[0].source)
  const libRef = useRef(library)
  const past = useRef<Library[]>([])
  const future = useRef<Library[]>([])

  const icon = library.icons.find((i) => i.id === activeId) ?? library.icons[0]
  const size = icon.variants[requestedSize] ? requestedSize : icon.source
  const iconId = icon.id

  useEffect(() => {
    const t = setTimeout(() => writeLibrary(localStorage, library), 200)
    return () => clearTimeout(t)
  }, [library])
  // Switching libraries unmounts the editor: save whatever the timer above hadn't yet.
  useEffect(() => () => writeLibrary(localStorage, libRef.current), [])

  const commit = useCallback((next: Library) => {
    libRef.current = next
    setLibrary(next)
  }, [])

  const checkpoint = useCallback(() => {
    past.current.push(libRef.current)
    if (past.current.length > 200) past.current.shift()
    future.current = []
  }, [])

  const update = useCallback(
    (fn: (l: Library) => Library, transient = false) => {
      if (!transient) checkpoint()
      commit(fn(libRef.current))
    },
    [checkpoint, commit],
  )

  const undo = useCallback(() => {
    const prev = past.current.pop()
    if (!prev) return
    future.current.push(libRef.current)
    // The library's name isn't part of undo; keep the current one.
    commit({ ...prev, name: libRef.current.name })
  }, [commit])

  const redo = useCallback(() => {
    const next = future.current.pop()
    if (!next) return
    past.current.push(libRef.current)
    commit({ ...next, name: libRef.current.name })
  }, [commit])

  const editIcon = useCallback(
    (fn: (i: Icon) => Icon, transient = false) => {
      update((l) => ({ ...l, icons: l.icons.map((i) => (i.id === iconId ? fn(i) : i)) }), transient)
    },
    [update, iconId],
  )

  /** Edit the shapes of the size on screen, or of `at` when given (say, the source). */
  const editShapes = useCallback(
    (fn: (s: Shape[]) => Shape[], transient = false, at = size) => {
      editIcon(
        (i) => {
          const before = shapesFor(i, at)
          const byId = new Map(before.map((s) => [s.id, s]))
          const shapes = fn(before).map(syncDeep).map((s) => syncBool(s, byId))
          return withShapes(i, at, shapes)
        },
        transient,
      )
    },
    [editIcon, size],
  )

  const setStroke = useCallback(
    (w: number, transient = false) => {
      editIcon((i) => withStroke(i, size, w), transient)
    },
    [editIcon, size],
  )

  /** Throw away a size's own drawing so it copies the main drawing again. */
  const followSource = useCallback(
    (at = size) => {
      editIcon((i) => (at === i.source ? i : copySize(i, at, i.source)))
    },
    [editIcon, size],
  )

  /** Make size `at` (the one on screen by default) take another size's drawing. */
  const copyFrom = useCallback(
    (from: number, at = size) => {
      editIcon((i) => copySize(i, at, from))
    },
    [editIcon, size],
  )

  const detach = useCallback(() => editShapes((s) => s), [editShapes])

  const useAsSource = useCallback(() => {
    editIcon((i) => ({
      ...i,
      source: size,
      variants: { ...i.variants, [size]: { ...i.variants[size], shapes: shapesFor(i, size) } },
    }))
  }, [editIcon, size])

  const addSize = useCallback(
    (s: number) => {
      editIcon((i) => (i.variants[s] ? i : { ...i, variants: { ...i.variants, [s]: { strokeWidth: styleStroke(libRef.current.style, s), shapes: null } } }))
      setSize(s)
    },
    [editIcon],
  )

  const removeSize = useCallback(
    (s: number) => {
      editIcon((i) => {
        if (s === i.source) return i
        const variants = { ...i.variants }
        delete variants[s]
        return { ...i, variants }
      })
    },
    [editIcon],
  )

  const rename = useCallback((name: string) => editIcon((i) => ({ ...i, name }), true), [editIcon])

  const addIcon = useCallback(() => {
    const icon = newIcon(`Untitled ${libRef.current.icons.length + 1}`, libRef.current.style)
    // Newest first, so a new icon lands at the top of the list, next to the New button.
    update((l) => ({ ...l, icons: [icon, ...l.icons] }))
    setActiveId(icon.id)
    setSize(icon.source)
  }, [update])

  /** A copy of an icon, every size included, as a new icon at the top of the list. */
  const duplicateIcon = useCallback(
    (id: string) => {
      const from = libRef.current.icons.find((i) => i.id === id)
      if (!from) return
      const icon: Icon = { ...structuredClone(from), id: uid(), name: `${from.name || 'Untitled'} copy` }
      update((l) => ({ ...l, icons: [icon, ...l.icons] }))
      setActiveId(icon.id)
      setSize(icon.source)
    },
    [update],
  )

  /**
   * A variation of an icon (Bell off of Bell): every size copied, or `shapes` at `size` as its
   * main drawing, linked to the original so it's grouped under it. Opens it.
   */
  /** Outline or filled for this icon; undefined goes back to reading it from the drawing. */
  const setIconPaint = useCallback(
    (paint: Icon['paint']) =>
      editIcon(({ paint: _old, ...rest }) => {
        void _old
        return paint ? { ...rest, paint } : rest
      }),
    [editIcon],
  )

  const makeVariation = useCallback(
    (id: string, name: string, drawn?: { size: number; shapes: Shape[] }) => {
      const from = libRef.current.icons.find((i) => i.id === id)
      if (!from) return
      const root = from.variantOf && libRef.current.icons.some((i) => i.id === from.variantOf) ? from.variantOf : from.id
      let icon: Icon = { ...structuredClone(from), id: uid(), name, variantOf: root }
      if (drawn) {
        const own = Object.fromEntries(Object.entries(icon.variants).map(([k, v]) => [k, { ...v, shapes: null }]))
        icon = withShapes({ ...icon, source: drawn.size, variants: own }, drawn.size, drawn.shapes)
      }
      const at = libRef.current.icons.findIndex((i) => i.id === from.id)
      update((l) => ({ ...l, icons: [...l.icons.slice(0, at + 1), icon, ...l.icons.slice(at + 1)] }))
      setActiveId(icon.id)
      setSize(icon.source)
      return icon.id
    },
    [update],
  )

  /** A new icon whose main drawing is `shapes` at `size`, in the library's sizes. Opens it. */
  const addIconWith = useCallback(
    (name: string, size: number, shapes: Shape[], tags?: string[]) => {
      const fresh = newIcon(name, libRef.current.style)
      const sized = fresh.variants[size] ? fresh : { ...fresh, variants: { ...fresh.variants, [size]: { strokeWidth: styleStroke(libRef.current.style, size), shapes: null } } }
      const drawn = withShapes(sized, size, shapes)
      const icon: Icon = tags?.length ? { ...drawn, tags } : drawn
      update((l) => ({ ...l, icons: [icon, ...l.icons] }))
      setActiveId(icon.id)
      setSize(size)
      return icon.id
    },
    [update],
  )

  /** Several new drawn icons at once, as one undo step (generating a set). Opens the first. */
  const addIcons = useCallback(
    (list: { name: string; size: number; shapes: Shape[]; tags?: string[]; more?: Record<number, Shape[]> }[]) => {
      if (!list.length) return
      const style = libRef.current.style
      const made = list.map(({ name, size, shapes, tags, more }) => {
        const fresh = newIcon(name, style)
        const sized = fresh.variants[size] ? fresh : { ...fresh, variants: { ...fresh.variants, [size]: { strokeWidth: styleStroke(style, size), shapes: null } } }
        let icon = withShapes(sized, size, shapes)
        // Sizes drawn on their own; the rest copy the main drawing.
        for (const [s, own] of Object.entries(more ?? {})) if (icon.variants[Number(s)] && own.length) icon = withShapes(icon, Number(s), own)
        return tags?.length ? { ...icon, tags } : icon
      })
      update((l) => ({ ...l, icons: [...made, ...l.icons] }))
      setActiveId(made[0].id)
      setSize(made[0].source)
    },
    [update],
  )

  /** Icons brought in from a paste or another library, ready as they are, at the top in one undo step. Opens the first. */
  const addPasted = useCallback(
    (icons: Icon[]) => {
      if (!icons.length) return
      update((l) => ({ ...l, icons: [...icons, ...l.icons] }))
      setActiveId(icons[0].id)
      setSize(icons[0].source)
    },
    [update],
  )

  /** Swap in another version of an icon (say, the one saved in the database). Undoable. */
  const replaceIcon = useCallback(
    (icon: Icon) => update((l) => ({ ...l, icons: l.icons.map((i) => (i.id === icon.id ? icon : i)) })),
    [update],
  )

  /** Change the tags of several icons at once, e.g. add one tag to every ticked icon. Undoable. */
  const setTags = useCallback(
    (ids: string[], fn: (tags: string[]) => string[]) =>
      update((l) => ({
        ...l,
        icons: l.icons.map((i) => {
          if (!ids.includes(i.id)) return i
          const tags = [...new Set(fn(i.tags ?? []).map((t) => t.trim()).filter(Boolean))]
          const { tags: _old, ...rest } = i
          return tags.length ? { ...rest, tags } : rest
        }),
      })),
    [update],
  )

  /** Rename a tag on every icon that has it, keeping its colour. Renaming onto an existing tag merges the two. Undoable. */
  const renameTag = useCallback(
    (from: string, to: string) => {
      const name = to.trim()
      if (!name || name === from) return
      update((l) => {
        const colors = { ...l.tagColors }
        if (colors[from] && !colors[name]) colors[name] = colors[from]
        delete colors[from]
        return {
          ...l,
          tagColors: colors,
          icons: l.icons.map((i) => (i.tags?.includes(from) ? { ...i, tags: [...new Set(i.tags.map((t) => (t === from ? name : t)))] } : i)),
        }
      })
    },
    [update],
  )

  /** Pick a tag's colour, shown as a dot on each icon that has it. Undoable. */
  /** A reviewed batch of tag changes (see core/tags.ts), as one undo step. */
  const applyTagPlan = useCallback((plan: TagPlan) => update((l) => planOnto(l, plan)), [update])

  const setTagColor = useCallback(
    (tag: string, color: string) => update((l) => ({ ...l, tagColors: { ...l.tagColors, [tag]: color } })),
    [update],
  )

  /** Bring in a library file's icons (see `mergeLibraries`). Undoable, as one step. */
  const importLibrary = useCallback(
    (incoming: Library, replace = true) => {
      const done = mergeLibraries(libRef.current, incoming, replace)
      if (!done.added && !done.replaced) return done
      update(() => done.library)
      setActiveId(done.library.icons[0].id)
      setSize(done.library.icons[0].source)
      return done
    },
    [update],
  )

  /** Rename the open library. Not an undo step: it's about the library, not its icons. */
  const renameLibrary = useCallback(
    (name: string) => {
      const n = name.trim()
      if (n) commit({ ...libRef.current, name: n })
    },
    [commit],
  )

  /**
   * Change the library's sizes and strokes, for new icons. With `everyIcon`, existing icons
   * also get any size they lack and the library's stroke at each listed size, as one undo step.
   */
  const setStyle = useCallback(
    (style: LibraryStyle, everyIcon: boolean) => {
      update((l) => {
        if (!everyIcon) return { ...l, style }
        const sizes = styleSizes(style)
        const icons = l.icons.map((i) => {
          const grown = withStyleSizes(i, style)
          const variants = { ...grown.variants }
          for (const s of sizes) variants[s] = { ...variants[s], strokeWidth: styleStroke(style, s) }
          return { ...grown, variants }
        })
        return { ...l, style, icons }
      })
    },
    [update],
  )

  /**
   * Set the library's look for the fields given and, with `icons`, bring every icon in line,
   * as one undo step. Returns how many icons changed and the ones worth checking by eye.
   */
  const restyle = useCallback(
    (next: LibraryStyle, fields: LookField[], icons: boolean) => {
      const style = mergeLook(libRef.current.style, next, fields)
      const done = icons ? restyleLibrary({ ...libRef.current, style }, style, fields) : null
      update((l) => ({ ...l, style, ...(done ? { icons: done.icons } : {}) }))
      return { changed: done?.changed ?? 0, check: done?.check ?? [] }
    },
    [update],
  )

  /** New drawings for several icons at once (Refine several), as one undo step. */
  const setManyShapes = useCallback(
    (picks: { id: string; size: number; shapes: Shape[] }[]) =>
      update((l) => ({
        ...l,
        icons: l.icons.map((i) => {
          const p = picks.find((x) => x.id === i.id)
          return p ? withShapes(i, p.size, p.shapes) : i
        }),
      })),
    [update],
  )

  /** Bring some icons in line with the library's style for the fields given, as one undo step. */
  const fixToStyle = useCallback(
    (fixes: { id: string; fields: LookField[] }[]) =>
      update((l) => ({
        ...l,
        icons: l.icons.map((i) => {
          const f = fixes.find((x) => x.id === i.id)
          return f && f.fields.length ? restyleIcon(i, l.style ?? {}, f.fields).icon : i
        }),
      })),
    [update],
  )

  /** Lock the style once approved, or unlock it, and set the reference icons. Undoable. */
  const setLocked = useCallback((locked: boolean) => update((l) => ({ ...l, style: { ...l.style, locked: locked || undefined } })), [update])
  /** The person's notes on the library, sent to Claude with every drawing. Empty clears it. */
  const setNotes = useCallback((field: 'notes' | 'about', text: string) => update((l) => ({ ...l, style: { ...l.style, [field]: text.trim() || undefined } })), [update])
  /** How apps should place the icons. Undefined goes back to the defaults. */
  const setUsage = useCallback((usage: Usage | undefined) => update((l) => ({ ...l, style: { ...l.style, usage } })), [update])
  /** Mark an icon fine as is in the Style check (with the kinds of issue it has now), or clear the mark. */
  const setFine = useCallback(
    (id: string, key: string | null) =>
      update((l) => {
        const { [id]: _was, ...rest } = l.style?.fine ?? {}
        const fine = key === null ? rest : { ...rest, [id]: key }
        return { ...l, style: { ...l.style, fine: Object.keys(fine).length ? fine : undefined } }
      }),
    [update],
  )
  const setReferences = useCallback((references: string[]) => update((l) => ({ ...l, style: { ...l.style, references: references.length ? references : undefined } })), [update])

  /** Replace the library's preview themes, as one undo step. */
  const setThemes = useCallback((themes: Theme[]) => update((l) => ({ ...l, style: { ...l.style, themes } })), [update])

  const removeIcon = useCallback(
    (id: string) => {
      update((l) => {
        const icons = l.icons.filter((i) => i.id !== id)
        return { ...l, icons: icons.length ? icons : [newIcon()] }
      })
    },
    [update],
  )

  return {
    library,
    icon,
    size,
    shapes: shapesFor(icon, size),
    variant: icon.variants[size],
    setActiveId,
    setSize,
    checkpoint,
    undo,
    redo,
    // Read while rendering: every undo, redo and edit commits, so these stay current.
    canUndo: past.current.length > 0,
    canRedo: future.current.length > 0,
    editShapes,
    setStroke,
    followSource,
    copyFrom,
    detach,
    useAsSource,
    addSize,
    removeSize,
    rename,
    addIcon,
    duplicateIcon,
    makeVariation,
    setIconPaint,
    addIconWith,
    addIcons,
    addPasted,
    removeIcon,
    replaceIcon,
    importLibrary,
    renameLibrary,
    setStyle,
    restyle,
    fixToStyle,
    setManyShapes,
    setLocked,
    setNotes,
    setUsage,
    setFine,
    setReferences,
    setThemes,
    setTags,
    renameTag,
    setTagColor,
    applyTagPlan,
  }
}

export type Editor = ReturnType<typeof useEditor>
