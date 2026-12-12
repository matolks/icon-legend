import { strToU8, zipSync } from 'fflate'
import { exportFiles, isBlank, slug } from './core/export'
import { librariesToFile, libraryToFile } from './core/libraryFile'
import type { Icon, Library, LibraryStyle } from './core/model'
import { PNG_NOTE, pngPlan, themeIconColor } from './core/png'
import { usageMarkdown } from './core/usage'

/** Hand a file to the browser as a download. */
export function save(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * One file downloads as a plain SVG. Anything more becomes a ZIP, with usage.md beside the
 * SVGs saying which size goes where. Returns the SVG count.
 */
export function downloadIcons(icons: Icon[], onlySize?: number, style?: LibraryStyle, libraryName?: string): number {
  const files = exportFiles(icons, onlySize, style)
  const paths = Object.keys(files)
  if (paths.length === 1) {
    save(paths[0].split('/')[1], files[paths[0]], 'image/svg+xml')
  } else if (paths.length) {
    const zipped = zipSync({ ...Object.fromEntries(paths.map((p) => [p, strToU8(files[p])])), 'usage.md': strToU8(usageMarkdown(libraryName, style)) })
    const name = icons.length === 1 ? `${slug(icons[0].name)}.zip` : 'icon-library.zip'
    save(name, zipped.slice().buffer as ArrayBuffer, 'application/zip')
  }
  return paths.length
}

/** A folder name per library, made unique when two share a name. */
function libraryFolders(libs: Library[]): [string, Library][] {
  const used = new Set<string>()
  return libs.map((lib) => {
    let folder = slug(lib.name || 'library')
    for (let n = 2; used.has(folder); n++) folder = `${slug(lib.name || 'library')}-${n}`
    used.add(folder)
    return [folder, lib]
  })
}

/** Every icon of each library as SVGs in one ZIP, a folder per library. Returns the file count. */
export function downloadLibrarySvgs(libs: Library[]): number {
  const all: Record<string, Uint8Array> = {}
  for (const [folder, lib] of libraryFolders(libs)) {
    const files = exportFiles(lib.icons.filter((i) => !isBlank(i)), undefined, lib.style)
    for (const [p, svg] of Object.entries(files)) all[`${folder}/${p}`] = strToU8(svg)
    if (Object.keys(files).length) all[`${folder}/usage.md`] = strToU8(usageMarkdown(lib.name, lib.style))
  }
  const count = Object.keys(all).filter((p) => p.endsWith('.svg')).length
  if (count) {
    const name = libs.length === 1 ? `${slug(libs[0].name || 'library')}-svgs.zip` : 'icon-libraries-svgs.zip'
    save(name, zipSync(all).slice().buffer as ArrayBuffer, 'application/zip')
  }
  return count
}

/** The libraries as a file to load back: a single library file for one, a bundle for several. */
export function downloadLibraryFile(libs: Library[]) {
  const day = new Date().toISOString().slice(0, 10)
  if (libs.length === 1) save(`${slug(libs[0].name || 'library')}-${day}.json`, libraryToFile(libs[0]), 'application/json')
  else save(`icon-libraries-${day}.json`, librariesToFile(libs), 'application/json')
}

/** Draw an SVG at `px` square on a transparent canvas and return the PNG bytes. Lossless. */
export function renderPng(svg: string, px: number): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    const img = new Image(px, px)
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = px
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('This browser cannot draw PNGs.'))
      ctx.drawImage(img, 0, 0, px, px)
      URL.revokeObjectURL(url)
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('The PNG could not be made.'))
        blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject)
      }, 'image/png')
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('The icon could not be drawn.'))
    }
    img.src = url
  })
}

async function pngEntries(icons: Icon[], onlySize: number | undefined, style: LibraryStyle | undefined, color: string, prefix = '') {
  const out: Record<string, Uint8Array> = {}
  for (const f of pngPlan(icons, onlySize, style, color)) out[prefix + f.path] = await renderPng(f.svg, f.px)
  return out
}

/** The icons as transparent PNGs at 1x, 2x and 3x of each size, in one ZIP with usage.md. Returns the PNG count. */
export async function downloadIconsPng(icons: Icon[], onlySize: number | undefined, style: LibraryStyle | undefined, libraryName: string | undefined, color: string): Promise<number> {
  const files = await pngEntries(icons, onlySize, style, color)
  const count = Object.keys(files).length
  if (count) {
    const zipped = zipSync({ ...files, 'usage.md': strToU8(usageMarkdown(libraryName, style) + PNG_NOTE) })
    const name = icons.length === 1 ? `${slug(icons[0].name)}-png.zip` : 'icon-library-png.zip'
    save(name, zipped.slice().buffer as ArrayBuffer, 'application/zip')
  }
  return count
}

/** Every icon of each library as PNGs in its theme's icon colour, a folder per library. Returns the PNG count. */
export async function downloadLibraryPngs(libs: Library[]): Promise<number> {
  const all: Record<string, Uint8Array> = {}
  for (const [folder, lib] of libraryFolders(libs)) {
    const files = await pngEntries(lib.icons.filter((i) => !isBlank(i)), undefined, lib.style, themeIconColor(lib.style), `${folder}/`)
    Object.assign(all, files)
    if (Object.keys(files).length) all[`${folder}/usage.md`] = strToU8(usageMarkdown(lib.name, lib.style) + PNG_NOTE)
  }
  const count = Object.keys(all).filter((p) => p.endsWith('.png')).length
  if (count) {
    const name = libs.length === 1 ? `${slug(libs[0].name || 'library')}-png.zip` : 'icon-libraries-png.zip'
    save(name, zipSync(all).slice().buffer as ArrayBuffer, 'application/zip')
  }
  return count
}
