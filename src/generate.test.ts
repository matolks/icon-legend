import { describe, expect, it } from 'vitest'
import { parseTitles, pool } from './generate'

describe('generate from titles', () => {
  it('reads names from lines, lists and commas, without repeats', () => {
    expect(parseTitles('- Bell\n2. car, Car\n\n• Weather alert ; sun')).toEqual(['Bell', 'car', 'Weather alert', 'sun'])
    expect(parseTitles('a\nb\nc', 2)).toEqual(['a', 'b'])
  })

  it('runs at most the limit at once and stops starting new work when aborted', async () => {
    let running = 0
    let peak = 0
    const done: number[] = []
    const stop = new AbortController()
    await pool(
      [1, 2, 3, 4, 5, 6, 7],
      3,
      async (n) => {
        running++
        peak = Math.max(peak, running)
        await new Promise((r) => setTimeout(r, 5))
        running--
        done.push(n)
        if (n === 4) stop.abort()
      },
      stop.signal,
    )
    expect(peak).toBe(3)
    expect(done.length).toBeLessThan(7)
    expect(done).toContain(4)
  })
})
