/**
 * The getting-started card on the Libraries screen: whether it's hidden, and whether the MCP
 * line has been copied (the one step the app can't see for itself).
 */
export const FIRST_RUN_KEY = 'icon-legend.first-run.v1'
/** Sent on window when Settings brings the card back, so an open Libraries screen shows it. */
export const FIRST_RUN_EVENT = 'icon-legend:first-run'

export type FirstRunState = { hidden: boolean; copiedMcp: boolean }
type Store = Pick<Storage, 'getItem' | 'setItem'>

export function readFirstRun(store: Store): FirstRunState {
  try {
    const o = JSON.parse(store.getItem(FIRST_RUN_KEY) ?? '{}') as Partial<FirstRunState>
    return { hidden: o.hidden === true, copiedMcp: o.copiedMcp === true }
  } catch {
    return { hidden: false, copiedMcp: false }
  }
}

export function writeFirstRun(store: Store, change: Partial<FirstRunState>): FirstRunState {
  const next = { ...readFirstRun(store), ...change }
  try {
    store.setItem(FIRST_RUN_KEY, JSON.stringify(next))
  } catch {
    // Storage full or blocked: the card just shows again next time.
  }
  return next
}
