import { useEffect, useState } from 'react'
import { health, type Health } from './agentClient'
import { databaseReady } from './database'
import { FIRST_RUN_EVENT, readFirstRun, writeFirstRun } from './firstRun'
import { BACKEND_NAMES, Command, MCP_LINES, type SettingsSection } from './Settings'

/**
 * Getting started, on the Libraries screen. Everything here is optional: the editor works on
 * its own. Items tick off from what the app can see (a database, a running helper); the MCP
 * step ticks once its line is copied. Hide it and it stays hidden until Settings brings it back.
 */
export function FirstRun({ onSettings }: { onSettings: (section: SettingsSection) => void }) {
  const [state, setState] = useState(() => readFirstRun(localStorage))
  const [agent, setAgent] = useState<Health | 'down' | null>(null)

  useEffect(() => {
    const again = () => setState(readFirstRun(localStorage))
    window.addEventListener(FIRST_RUN_EVENT, again)
    return () => window.removeEventListener(FIRST_RUN_EVENT, again)
  }, [])
  useEffect(() => {
    if (state.hidden) return
    let live = true
    health().then(
      (h) => live && setAgent(h),
      () => live && setAgent('down'),
    )
    return () => {
      live = false
    }
  }, [state.hidden])

  if (state.hidden) return null
  const agentReady = typeof agent === 'object' && !!agent?.ready
  const done = [databaseReady, agentReady, state.copiedMcp]
  const count = done.filter(Boolean).length

  return (
    <section className="first-run" aria-labelledby="first-run-title">
      <div className="first-run-head">
        <div>
          <h2 id="first-run-title">Getting started</h2>
          <p>Drawing, libraries, preview and export work right away. These are extras, all optional.</p>
        </div>
        <span className="first-run-count">
          {count} of 3
        </span>
        <button className="icon-btn" aria-label="Hide getting started" title="Hide. Settings can bring it back." onClick={() => setState(writeFirstRun(localStorage, { hidden: true }))}>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>
      <ol className="first-run-list">
        <li className={done[0] ? 'done' : ''}>
          <span className="first-run-mark" aria-hidden="true">
            {done[0] ? '✓' : '1'}
          </span>
          <div className="first-run-what">
            <b>
              Sync with a database <span className="set-tag">Optional</span>
            </b>
            <p>{databaseReady ? 'Connected. Your libraries can sync and back up.' : 'Connect your own Supabase project to back up and sync libraries.'}</p>
          </div>
          <button onClick={() => onSettings('database')}>{databaseReady ? 'Open' : 'Set up'}</button>
        </li>
        <li className={done[1] ? 'done' : ''}>
          <span className="first-run-mark" aria-hidden="true">
            {done[1] ? '✓' : '2'}
          </span>
          <div className="first-run-what">
            <b>
              Ask, Regenerate and Generate <span className="set-tag">Optional</span>
            </b>
            <p>
              {agent === null
                ? 'Checking the helper…'
                : agentReady && typeof agent === 'object'
                  ? `Ready, using ${agent.backend ? BACKEND_NAMES[agent.backend] : agent.model}.`
                  : 'Needs the local helper, with your Claude Code, Codex or an API key.'}
            </p>
          </div>
          <button onClick={() => onSettings('agents')}>{agentReady ? 'Open' : 'Set up'}</button>
        </li>
        <li className={done[2] ? 'done' : ''}>
          <span className="first-run-mark" aria-hidden="true">
            {done[2] ? '✓' : '3'}
          </span>
          <div className="first-run-what">
            <b>Use it from Claude Code or Codex</b>
            <p>Run npm run mcp:build once, then add the server. No key needed.</p>
            <Command text={MCP_LINES.claude} onCopy={() => setState(writeFirstRun(localStorage, { copiedMcp: true }))} />
          </div>
        </li>
      </ol>
    </section>
  )
}
