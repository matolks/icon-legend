import { describe, expect, it } from 'vitest'
import { namesToDraw, STARTER_SETS, starterNames } from './starters'

describe('starter sets', () => {
  it('has an essentials set of about 60 names, each once', () => {
    const e = STARTER_SETS.find((s) => s.id === 'essentials')!
    expect(e.names.length).toBeGreaterThanOrEqual(55)
    expect(e.names.length).toBeLessThanOrEqual(70)
    expect(new Set(e.names.map((n) => n.toLowerCase())).size).toBe(e.names.length)
  })

  it('gives every set a unique id', () => {
    expect(new Set(STARTER_SETS.map((s) => s.id)).size).toBe(STARTER_SETS.length)
  })

  it('joins sets without repeats, in set order', () => {
    const both = starterNames(['navigation', 'commerce'])
    expect(both[0]).toBe('Arrow up right')
    expect(both.filter((n) => n === 'Return')).toHaveLength(1)
    expect(starterNames([])).toEqual([])
  })

  it('skips names the library already has, ignoring case and blanks', () => {
    expect(namesToDraw(['Home', 'Search', ' '], ['search', 'Invoice '], ['home'])).toEqual(['Search', 'Invoice'])
  })
})
