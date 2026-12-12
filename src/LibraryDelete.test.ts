import { describe, expect, it } from 'vitest'
import { deleteChoices, nameMatches } from './LibraryDelete'

describe('deleting a library', () => {
  it('offers browser only, everywhere, or both', () => {
    expect(deleteChoices(true, true)).toEqual(['browser', 'everywhere'])
    expect(deleteChoices(true, false)).toEqual(['browser'])
    expect(deleteChoices(false, true)).toEqual(['everywhere'])
    expect(deleteChoices(false, false)).toEqual([])
  })

  it('takes the typed name without fuss over case or spaces', () => {
    expect(nameMatches('  shop ', 'Shop')).toBe(true)
    expect(nameMatches('Sho', 'Shop')).toBe(false)
  })
})
