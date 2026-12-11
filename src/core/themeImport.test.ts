import { describe, expect, it } from 'vitest'
import { starterTheme } from './theme'
import { agentPrompt, templateText, themeFromCode, themeTemplate, THEME_FORMAT } from './themeImport'

const base = starterTheme()

describe('theme from code', () => {
  it('reads a Tailwind config without running it', () => {
    const config = `import type { Config } from 'tailwindcss'
    import forms from '@tailwindcss/forms'
    // brand colours
    export default {
      content: ['./src/**/*.{ts,tsx}'],
      theme: {
        extend: {
          colors: {
            ...defaults,
            primary: { 50: '#f5f3ff', 500: '#8b5cf6', 600: '#7c3aed', DEFAULT: '#6d28d9', foreground: '#ffffff' },
            background: 'hsl(var(--background))',
            surface: "#fafafa",
            danger: { 400: '#f87171', 600: '#dc2626' },
          },
          borderRadius: { lg: '0.75rem', md: \`calc(\${x} - 2px)\` },
          fontFamily: { sans: ['Inter Variable', ...fontFamily.sans] },
        },
      },
      plugins: [forms],
    } satisfies Config`
    const r = themeFromCode([{ name: 'tailwind.config.ts', text: config }], base)
    expect(r.read).toEqual(['tailwind.config.ts: Tailwind config'])
    expect(r.theme.light).toMatchObject({ accent: '#6d28d9', onAccent: '#ffffff', surface: '#fafafa', danger: '#dc2626' })
    expect(r.theme.light.background).toBe(base.light.background) // a var() isn't a colour
    expect(r.theme.radius).toBe(12)
    expect(r.theme.font).toBe("'Inter Variable'")
    expect(r.sources['light.accent']).toBe('tailwind.config.ts: colors-primary')
  })

  it('reads a Tailwind v4 @theme block and SCSS variables', () => {
    const v4 = themeFromCode('@import "tailwindcss";\n@theme {\n  --color-primary: oklch(0.55 0.2 270);\n  --radius-lg: 10px;\n  --font-sans: Geist, sans-serif;\n}', base)
    expect(v4.theme.light.accent).toBe('oklch(0.55 0.2 270)')
    expect(v4.theme).toMatchObject({ radius: 10, font: 'Geist, sans-serif' })
    const scss = themeFromCode('$primary: #0ea5e9;\n$text: #111827;\n$primary-dark: #38bdf8;\n$border-radius: 6px;', base)
    expect(scss.theme.light).toMatchObject({ accent: '#0ea5e9', text: '#111827' })
    expect(scss.theme.dark.accent).toBe('#38bdf8')
    expect(scss.theme.radius).toBe(6)
  })

  it('merges several files and says what each was and what it kept', () => {
    const r = themeFromCode(
      [
        { name: 'globals.css', text: ':root { --background: #fff; --primary: #2563eb; } .dark { --background: #000; }' },
        { name: 'tailwind.config.js', text: 'module.exports = { theme: { extend: { fontFamily: { sans: ["Inter", "sans-serif"] } } } }' },
      ],
      base,
    )
    expect(r.read).toEqual(['globals.css: CSS', 'tailwind.config.js: Tailwind config'])
    expect(r.theme.light.accent).toBe('#2563eb')
    expect(r.theme.dark.background).toBe('#000')
    expect(r.theme.font).toBe('Inter, sans-serif')
    expect(r.filled).toEqual(expect.arrayContaining(['Background (light)', 'Background (dark)', 'Accent (light)', 'Font']))
    expect(r.kept).toEqual(expect.arrayContaining(['Accent (dark)', 'Corner radius', 'Small icon size']))
  })

  it('reads a filled theme.json, blanks keep the defaults', () => {
    const t = themeTemplate('Acme')
    t.light.accent = '#e11d48'
    t.dark.accent = 'hsl(350 90% 65%)'
    t.radius = 8
    t.sizes.sm = 14
    t.sizes.md = 18
    t.sources['light.accent'] = 'app/globals.css --primary'
    const r = themeFromCode([{ name: 'theme.json', text: JSON.stringify(t) }], base)
    expect(r.read).toEqual(['theme.json: theme file'])
    expect(r.theme).toMatchObject({ name: 'Acme', radius: 8 })
    expect(r.theme.light.accent).toBe('#e11d48')
    expect(r.theme.light.text).toBe(base.light.text)
    expect(r.theme.sizes).toMatchObject({ xs: 12, sm: 14, md: 18, lg: 24 })
    expect(r.sources['light.accent']).toBe('theme.json: app/globals.css --primary')
  })

  it('keeps role sizes in order when only some were found', () => {
    const t = themeTemplate()
    t.sizes.sm = 28
    expect(themeFromCode(JSON.stringify(t), base).theme.sizes).toEqual({ xs: 12, sm: 28, md: 28, lg: 28, xl: 32 })
  })

  it('says exactly what is wrong in a theme file', () => {
    const t = { ...themeTemplate(), light: { ...themeTemplate().light, accent: 'var(--primary)', glow: '#fff' }, radius: 'big', sizes: { sm: 2, huge: 40 }, extra: 1 }
    let msg = ''
    try {
      themeFromCode([{ name: 'theme.json', text: JSON.stringify(t) }], base)
    } catch (e) {
      msg = (e as Error).message
    }
    expect(msg).toMatch(/^theme.json has 6 problems/)
    expect(msg).toContain('"extra" isn\'t part of a theme file')
    expect(msg).toContain('light.accent is "var(--primary)", which isn\'t a CSS colour; resolve the variable')
    expect(msg).toContain("light.glow isn't a theme colour")
    expect(msg).toContain('radius is "big"')
    expect(msg).toContain('sizes.sm is 2')
    expect(msg).toContain("sizes.huge isn't a role")
    expect(() => themeFromCode(JSON.stringify({ ...themeTemplate(), format: 'icon-legend-theme/9' }), base)).toThrow(/reads icon-legend-theme\/1/)
  })

  it('points at the line of broken JSON and says when it finds nothing', () => {
    expect(() => themeFromCode([{ name: 'theme.json', text: '{\n  "name": "x",\n  "light": {,\n}' }], base)).toThrow(/theme.json looks like JSON but doesn't parse/)
    expect(() => themeFromCode('body { margin: 0 }', base)).toThrow(/Found no colours/)
    expect(() => themeFromCode([{ text: '  ' }], base)).toThrow(/Paste or drop/)
  })

  it('gives agents a template and a prompt that match', () => {
    const t = JSON.parse(templateText())
    expect(t.format).toBe(THEME_FORMAT)
    expect(Object.keys(t.light)).toHaveLength(11)
    expect(() => themeFromCode(templateText(), base)).toThrow(/Found no colours/) // a blank template gives nothing
    const p = agentPrompt('Acme app')
    expect(p).toContain(templateText())
    expect(p).toContain('library "Acme app"')
    expect(p).toContain('import_theme')
  })
})
