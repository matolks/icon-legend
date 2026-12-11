import { describe, expect, it } from 'vitest'
import { FIRST_RUN_KEY, readFirstRun, writeFirstRun } from './firstRun'

const memory = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m }
}

describe('first-run card state', () => {
  it('starts shown with nothing copied', () => {
    expect(readFirstRun(memory())).toEqual({ hidden: false, copiedMcp: false })
  })
  it('remembers hiding and copying, and can be shown again', () => {
    const s = memory()
    writeFirstRun(s, { copiedMcp: true })
    writeFirstRun(s, { hidden: true })
    expect(readFirstRun(s)).toEqual({ hidden: true, copiedMcp: true })
    writeFirstRun(s, { hidden: false })
    expect(readFirstRun(s)).toEqual({ hidden: false, copiedMcp: true })
  })
  it('shrugs off a broken value', () => {
    const s = memory()
    s.m.set(FIRST_RUN_KEY, '{oops')
    expect(readFirstRun(s)).toEqual({ hidden: false, copiedMcp: false })
  })
})
