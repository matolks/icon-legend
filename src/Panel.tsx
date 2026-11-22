import { useEffect, useState, type ReactNode } from 'react'

const KEY = 'icon-legend.panels.v1'

function readClosed(): Record<string, boolean> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, boolean>
  } catch {
    return {}
  }
}

/**
 * One section of the edit panel. Its header folds it away; which ones are folded is
 * remembered in this browser, so the panel stays the way you like it.
 */
export function Panel({
  id, title, meta, icon, children, startClosed, onToggle,
}: {
  id: string
  title: ReactNode
  meta?: ReactNode
  icon?: ReactNode
  children: ReactNode
  startClosed?: boolean
  /** Told whether the panel is open, when it appears, folds or unfolds, and goes. */
  onToggle?: (open: boolean) => void
}) {
  const [closed, setClosed] = useState(() => readClosed()[id] ?? !!startClosed)
  useEffect(() => {
    onToggle?.(!closed)
    return () => onToggle?.(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closed])
  const toggle = () => {
    const next = !closed
    setClosed(next)
    try {
      localStorage.setItem(KEY, JSON.stringify({ ...readClosed(), [id]: next }))
    } catch {
      /* storage blocked: it just won't be remembered */
    }
  }
  return (
    <section className={closed ? 'panel closed' : 'panel'}>
      <h2 className="panel-head">
        <button aria-expanded={!closed} onClick={toggle}>
          <svg className="chev" viewBox="0 0 10 10" width="10" height="10" aria-hidden="true">
            <path d="M3 2l3.5 3L3 8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {icon}
          <span className="panel-title">{title}</span>
          {meta && <span className="panel-meta">{meta}</span>}
        </button>
      </h2>
      {!closed && <div className="panel-body">{children}</div>}
    </section>
  )
}
