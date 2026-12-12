import { exportFiles } from './export'
import type { Icon, LibraryStyle } from './model'
import { themesOf } from './theme'

/** PNGs go out at 1x, 2x and 3x of each size, for screens of every density. */
export const PNG_SCALES = [1, 2, 3] as const

/** The colour icons use in the library's first theme (light), else near-black. */
export function themeIconColor(style?: LibraryStyle): string {
  return themesOf(style)[0]?.light.text || '#14181b'
}

/** home-24.png, home-24@2x.png, home-24@3x.png: the names iOS, Android and the web all read. */
export const pngName = (svgPath: string, scale: number) => svgPath.replace(/\.svg$/, scale === 1 ? '.png' : `@${scale}x.png`)

/** The SVG made ready to draw as a PNG: one fixed colour, and drawn at `px` square. */
export function pngSvg(svg: string, color: string, px: number): string {
  const safe = color.replace(/["<>&]/g, '')
  return svg
    .replace(/currentColor/g, safe)
    .replace(/ width="[\d.]+" height="[\d.]+"/, ` width="${px}" height="${px}"`)
}

/** Every PNG a download holds, keyed by path, with the SVG and pixel size to draw each from. */
export function pngPlan(icons: Icon[], onlySize: number | undefined, style: LibraryStyle | undefined, color: string) {
  const files = exportFiles(icons, onlySize, style)
  return Object.entries(files).flatMap(([path, svg]) => {
    const size = Number(/-(\d+)\.svg$/.exec(path)?.[1] ?? 24)
    return PNG_SCALES.map((scale) => ({ path: pngName(path, scale), svg: pngSvg(svg, color, size * scale), px: size * scale }))
  })
}

/** Added to usage.md in a PNG download. */
export const PNG_NOTE = `
## PNG files

Each size comes at 1x, 2x and 3x: \`home-24.png\`, \`home-24@2x.png\`, \`home-24@3x.png\`. Show the 1x size on screen and let the platform pick the density. The colour is baked in, so export again for another colour, or use the SVGs where the icon should follow the text colour.
`
