import { describe, expect, it } from 'vitest'
import { fillSlots, planRedraw, type Slot } from './AskPanel'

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
})
