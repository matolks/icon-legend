import { describe, expect, it } from 'vitest'
import { cleanUsage, sizeFor, usageMarkdown, usageOf, usageRules } from './usage'

describe('icon usage', () => {
  it('fills defaults and takes sizes from the theme roles', () => {
    const style = { sizes: [16, 24] }
    expect(usageOf(style).places.button).toBe('md')
    expect(sizeFor('inline', style)).toBe(16)
    expect(sizeFor('nav', style)).toBe(24)
    expect(sizeFor('button', style)).toBe(20)
    expect(sizeFor('button', { ...style, usage: { places: { button: 'lg' } } })).toBe(24)
  })

  it('keeps only valid changes that differ from the defaults', () => {
    expect(cleanUsage({ places: { button: 'md' }, target: 44, gap: 8 })).toBeUndefined()
    expect(cleanUsage({ places: { nav: 'xl' }, target: 48.4, notes: '  Labels on tabs. ' })).toEqual({ places: { nav: 'xl' }, target: 48, notes: 'Labels on tabs.' })
    expect(cleanUsage({ places: { nav: null } }, { places: { nav: 'xl' }, gap: 6 })).toEqual({ gap: 6 })
    expect(cleanUsage(null, { gap: 6 })).toBeUndefined()
    expect(() => cleanUsage({ places: { sidebar: 'md' } })).toThrow(/Unknown place/)
    expect(() => cleanUsage({ places: { button: 'huge' } })).toThrow(/xs, sm/)
    expect(() => cleanUsage({ target: 4 })).toThrow(/16 to 96/)
    expect(() => cleanUsage({ selected: 'bold' })).toThrow(/filled/)
  })

  it('writes usage.md with the table, rules and notes', () => {
    const md = usageMarkdown('App icons', { sizes: [16, 24], usage: { target: 48, selected: 'accent', notes: 'No icons in body text.' } })
    expect(md).toMatch(/^# Using App icons/)
    expect(md).toContain('| Buttons | md (medium) | 20 px |')
    expect(md).toContain('48 × 48 px')
    expect(md).toContain('accent colour')
    expect(md).toContain('## Notes\n\nNo icons in body text.')
    expect(usageRules(usageOf()).join(' ')).toContain('currentColor')
  })
})
