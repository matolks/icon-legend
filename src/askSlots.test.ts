import { describe, expect, it } from 'vitest'
import { fillSlots, planRedraw, showHeld, type Slot } from './AskPanel'

const d = (note: string) => ({ shapes: [], note, errors: [], findings: [], usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }) as never

describe('Ask Claude options', () => {
  it('draws three the first time', () => {
    const { slots, redo } = planRedraw([])
    expect(redo).toEqual([0, 1, 2])
    expect(slots.every((x) => x.state === 'drawing')).toBe(true)
  })

  it('keeps the kept ones in place and redraws only the others', () => {
    const before: Slot[] = [
      { draft: d('a'), kept: false, state: 'ready' },
      { draft: d('b'), kept: true, state: 'ready' },
      { draft: d('c'), kept: false, state: 'ready' },
    ]
    const { slots, redo } = planRedraw(before)
    expect(redo).toEqual([0, 2])
    expect(slots[1]).toBe(before[1])
    const after = fillSlots(slots, redo, [d('x')])
    expect(after.map((x) => (x.draft as { note: string } | null)?.note ?? x.state)).toEqual(['x', 'b', 'failed'])
    expect(after[1].kept).toBe(true)
  })

  it('puts versions the style bar held back into the empty tiles when asked', () => {
    const slots = fillSlots(planRedraw([]).slots, [0, 1, 2], [d('passed')])
    expect(slots.map((x) => x.state)).toEqual(['ready', 'failed', 'failed'])
    const shown = showHeld(slots, [d('held 1'), d('held 2'), d('held 3')])
    expect(shown.map((x) => x.draft?.note)).toEqual(['passed', 'held 1', 'held 2'])
    expect(shown.every((x) => x.state === 'ready')).toBe(true)
  })
})
