import { strToU8, zipSync } from 'fflate'
import { shapeD, strokeD } from './geometry'
import { shapesFor, sizesOf, type Icon } from './model'

export const slug = (s: string) =>
  s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'icon'

export function svgFor(icon: Icon, size: number): string {
  const v = icon.variants[size]
  const paths = shapesFor(icon, size).flatMap((s) => {
    const fill = s.fill ? ' fill="currentColor"' : ''
    const stroke = s.stroke ? '' : ' stroke="none"'
    const rule = s.contours.length > 1 ? ' fill-rule="evenodd"' : ''
    const d = shapeD(s)
    // A filled and stroked shape strokes only its outer edges, so its holes keep their size:
    // the fill and the outline go out as two paths.
    const outline = s.fill && s.stroke ? strokeD(s) : d
    if (outline !== d) return [`  <path d="${d}" fill="currentColor" stroke="none"${rule}/>`, `  <path d="${outline}"/>`]
    return [`  <path d="${d}"${fill}${stroke}${rule}/>`]
  })
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" stroke="currentColor" stroke-width="${v.strokeWidth}" stroke-linecap="round" stroke-linejoin="round">`,
    ...paths,
    '</svg>',
    '',
  ].join('\n')
}

/** Every size of an icon as finished SVG text, keyed by size. */
export function svgsFor(icon: Icon): Record<string, string> {
  return Object.fromEntries(sizesOf(icon).map((s) => [String(s), svgFor(icon, s)]))
}

export const isBlank = (icon: Icon) => sizesOf(icon).every((s) => shapesFor(icon, s).length === 0)

/** The files a download contains, keyed by path. Icons without `onlySize` are left out. */
export function exportFiles(icons: Icon[], onlySize?: number): Record<string, string> {
  const files: Record<string, string> = {}
  const used = new Set<string>()
  for (const icon of icons) {
    const sizes = sizesOf(icon).filter((s) => onlySize === undefined || s === onlySize)
    if (!sizes.length) continue
    let base = slug(icon.name)
    for (let n = 2; used.has(base); n++) base = `${slug(icon.name)}-${n}`
    used.add(base)
    for (const s of sizes) files[`${base}/${base}-${s}.svg`] = svgFor(icon, s)
  }
  return files
}

export function save(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** One file downloads as a plain SVG. Anything more becomes a ZIP. Returns the file count. */
export function downloadIcons(icons: Icon[], onlySize?: number): number {
  const files = exportFiles(icons, onlySize)
  const paths = Object.keys(files)
  if (paths.length === 1) {
    save(paths[0].split('/')[1], files[paths[0]], 'image/svg+xml')
  } else if (paths.length) {
    const zipped = zipSync(Object.fromEntries(paths.map((p) => [p, strToU8(files[p])])))
    const name = icons.length === 1 ? `${slug(icons[0].name)}.zip` : 'icon-library.zip'
    save(name, zipped.slice().buffer as ArrayBuffer, 'application/zip')
  }
  return paths.length
}
