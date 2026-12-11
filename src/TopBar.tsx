import { markD } from './core/mark'

/** The header's mark, drawn from the same shapes as the favicon (see mark.ts). */
const MARK_D = markD(24)

export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d={MARK_D} fill="var(--ink)" fillRule="evenodd" />
      </svg>
      Icon Legend
    </span>
  )
}

export type Screen = 'libraries' | 'settings'

/** The header on the screens outside a library: Libraries and Settings. */
export function TopBar({ on, go }: { on: Screen; go: (s: Screen) => void }) {
  return (
    <header className="top">
      <Brand />
      <nav className="views" aria-label="Screens">
        {(['libraries', 'settings'] as const).map((s) => (
          <button key={s} className={on === s ? 'view on' : 'view'} aria-current={on === s ? 'page' : undefined} onClick={() => go(s)}>
            {s === 'libraries' ? 'Libraries' : 'Settings'}
          </button>
        ))}
      </nav>
    </header>
  )
}
