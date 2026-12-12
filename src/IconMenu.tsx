import { useEffect, useRef, useState } from 'react'

export type IconMenuItem = { label: string; onClick: () => void; keys?: string; title?: string; danger?: boolean }

/** An icon's ⋯ menu: copy, copy or move to another library, variation, delete. */
export function IconMenu({ name, items, className }: { name: string; items: IconMenuItem[]; className: string }) {
  // Where the menu sits, fixed to the window so a scrolling list can't clip it.
  const [at, setAt] = useState<{ top: number; left: number } | null>(null)
  const open = !!at
  const setOpen = (v: boolean) => {
    if (!v) return setAt(null)
    const r = box.current?.getBoundingClientRect()
    if (!r) return
    const width = 200
    const left = Math.max(8, Math.min(r.right - width, window.innerWidth - width - 8))
    const top = r.bottom + 220 > window.innerHeight ? Math.max(8, r.top - 220) : r.bottom + 4
    setAt({ top, left })
  }
  const box = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    const onScroll = () => setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [open])
  return (
    <span className={open ? 'icon-menu open' : 'icon-menu'} ref={box}>
      <button className={className} aria-haspopup="menu" aria-expanded={open} aria-label={`More for ${name}`} title="Copy, move, variation, delete" onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <circle cx="3.5" cy="8" r="1.3" fill="currentColor" />
          <circle cx="8" cy="8" r="1.3" fill="currentColor" />
          <circle cx="12.5" cy="8" r="1.3" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <span className="icon-pop" role="menu" style={{ top: at.top, left: at.left }}>
          {items.map((it) => (
            <button
              key={it.label}
              role="menuitem"
              className={it.danger ? 'danger' : undefined}
              title={it.title}
              onClick={() => {
                setOpen(false)
                it.onClick()
              }}
            >
              <span>{it.label}</span>
              {it.keys && <kbd>{it.keys}</kbd>}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}
