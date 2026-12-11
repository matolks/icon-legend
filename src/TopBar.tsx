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

/** The gear that opens Settings, beside Export in a library and on its own on Libraries. */
export function SettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="icon-btn gear" aria-label="Settings" title="Settings" onClick={() => onClick()}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="8" cy="8" r="2.2" />
        <path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" />
      </svg>
    </button>
  )
}

/** The header on the Libraries screen. */
export function TopBar({ onSettings }: { onSettings: () => void }) {
  return (
    <header className="top">
      <Brand />
      <span className="spacer" />
      <SettingsButton onClick={() => onSettings()} />
    </header>
  )
}
