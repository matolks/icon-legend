import { describe, expect, it } from 'vitest'
import { newIcon, type Library } from './model'
import { applyTagPlan, planSize, tidyPlan } from './tags'

const lib = (): Library => ({
  icons: [
    { ...newIcon('Bell'), id: 'bell', tags: ['Alerts', 'ui'] },
    { ...newIcon('Run'), id: 'run', tags: ['sport', 'sports'] },
    { ...newIcon('Car'), id: 'car' },
  ],
  tagColors: { sports: '#2e7d4f', Alerts: '#c9006a' },
})

describe('tag plans', () => {
  it('drops unknown tags, icons and repeats, and cleans new names', () => {
    const plan = tidyPlan(
      {
        renames: [{ from: 'sports', to: ' Sport ' }, { from: 'ghost', to: 'x' }, { from: 'sports', to: 'again' }, { from: 'ui', to: 'ui' }],
        removes: [{ tag: 'sports' }, { tag: 'nope' }],
        adds: [{ id: 'car', tags: ['Transport', 'transport', ''] }, { id: 'bell', tags: ['ui'] }, { id: 'nobody', tags: ['x'] }],
      },
      lib(),
    )
    expect(plan.renames).toEqual([{ from: 'sports', to: 'sport' }])
    expect(plan.removes).toEqual([])
    expect(plan.adds).toEqual([{ id: 'car', tags: ['transport'] }])
    expect(planSize(plan)).toBe(2)
  })

  it('applies renames, merges, removals and additions in one go', () => {
    const out = applyTagPlan(lib(), {
      renames: [{ from: 'sports', to: 'sport' }, { from: 'Alerts', to: 'alerts' }],
      removes: [{ tag: 'ui' }],
      adds: [{ id: 'car', tags: ['transport'] }],
    })
    expect(out.icons.map((i) => i.tags)).toEqual([['alerts'], ['sport'], ['transport']])
    expect(out.tagColors).toEqual({ sport: '#2e7d4f', alerts: '#c9006a' })
    const same = lib()
    expect(applyTagPlan(same, {}).icons[0]).toBe(same.icons[0])
  })
})
