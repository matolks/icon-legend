import { describe, expect, it } from 'vitest'
import { checkTheme, defaultRoleSizes, isColor, isStretched, nearestMaster, starterTheme, themesOf } from './theme'
import { themeFromText } from './themeImport'

describe('themes', () => {
  it('starts every library with a starter that it does not store', () => {
    const t = themesOf(undefined)
    expect(t).toHaveLength(1)
    expect(t[0].id).toBe('starter')
    const own = starterTheme(undefined, 'Mine')
    expect(themesOf({ themes: [own] })).toEqual([own])
  })

  it('takes role sizes from the library sizes', () => {
    expect(defaultRoleSizes(undefined)).toEqual({ xs: 12, sm: 16, md: 20, lg: 24, xl: 32 })
    expect(defaultRoleSizes({ sizes: [20, 28] })).toEqual({ xs: 15, sm: 20, md: 24, lg: 28, xl: 37 })
    expect(defaultRoleSizes({ sizes: [16] })).toMatchObject({ sm: 16, lg: 24 })
  })

  it('lays partial input over a base and reports every problem at once', () => {
    const base = starterTheme()
    const t = checkTheme({ name: ' Brand ', light: { accent: 'oklch(0.6 0.2 250)' }, radius: 8, sizes: { md: 22 } }, base)
    expect(t).toMatchObject({ id: base.id, name: 'Brand', radius: 8 })
    expect(t.light.accent).toBe('oklch(0.6 0.2 250)')
    expect(t.light.text).toBe(base.light.text)
    expect(t.sizes.md).toBe(22)
    expect(() => checkTheme({ light: { accent: 'url(x)', glow: '#fff' }, radius: 99, sizes: { md: 40 } }, base)).toThrow(/light.accent.*light.glow.*md is smaller|radius/s)
  })

  it('knows a colour', () => {
    for (const ok of ['#fff', '#12345678', 'rgb(1 2 3 / 0.5)', 'hsl(220 10% 20%)', 'rebeccapurple']) expect(isColor(ok)).toBe(true)
    for (const bad of ['url(x)', 'red; x', 'inherit', '#12', '']) expect(isColor(bad)).toBe(false)
  })

  it('picks the nearest drawing and flags big stretches', () => {
    expect(nearestMaster([16, 24], 20)).toBe(24)
    expect(nearestMaster([16, 24], 19)).toBe(16)
    expect(nearestMaster([16, 20, 24], 21)).toBe(20)
    expect(isStretched(12, 16)).toBe(false)
    expect(isStretched(11, 16)).toBe(true)
  })
})

describe('theme import', () => {
  const base = starterTheme()

  it('reads shadcn style CSS with a dark block', () => {
    const css = `:root {
      --background: 0 0% 100%;
      --foreground: 222 47% 11%;
      --card: #fafafa;
      --popover: #f4f4f5;
      --primary: #7c3aed;
      --primary-foreground: #ffffff;
      --muted: #f4f4f5;
      --muted-foreground: #71717a;
      --destructive: #ef4444;
      --radius: 0.5rem;
      --font-sans: 'Inter', sans-serif;
    }
    .dark { --background: #09090b; --foreground: #fafafa; --primary: #a78bfa; }`
    const { theme, filled } = themeFromText(css, base)
    expect(theme.light.background).toBe('hsl(0 0% 100%)')
    expect(theme.light.text).toBe('hsl(222 47% 11%)')
    expect(theme.light.surface).toBe('#fafafa')
    expect(theme.light.raised).toBe('#f4f4f5')
    expect(theme.light.accent).toBe('#7c3aed')
    expect(theme.light.onAccent).toBe('#ffffff')
    expect(theme.light.textMuted).toBe('#71717a')
    expect(theme.light.danger).toBe('#ef4444')
    expect(theme.dark.background).toBe('#09090b')
    expect(theme.dark.accent).toBe('#a78bfa')
    expect(theme.dark.surface).toBe(base.dark.surface)
    expect(theme.radius).toBe(8)
    expect(theme.font).toBe("'Inter', sans-serif")
    expect(filled).toContain('Accent (dark)')
  })

  it('reads a JSON tokens file', () => {
    const json = JSON.stringify({ color: { bg: { value: '#101010' }, text: { $value: '#eeeeee' }, brand: { value: '#00aa88' } }, icon: { size: { sm: '14px', lg: '1.5rem' } } })
    const { theme } = themeFromText(json, base)
    expect(theme.light).toMatchObject({ background: '#101010', text: '#eeeeee', accent: '#00aa88' })
    expect(theme.sizes).toMatchObject({ sm: 14, lg: 24 })
  })

  it('says so when it finds nothing', () => {
    expect(() => themeFromText('body { margin: 0 }', base)).toThrow(/Found no colours/)
    expect(() => themeFromText('{ nope', base)).toThrow(/JSON/)
  })
})
