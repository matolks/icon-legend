import { strToU8, zipSync } from 'fflate'
import { exportFiles, isBlank, slug } from './core/export'
import { librariesToFile, libraryToFile } from './core/libraryFile'
import type { Icon, Library, LibraryStyle } from './core/model'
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

/** Every icon of each library as SVGs in one ZIP, a folder per library. Returns the file count. */
export function downloadLibrarySvgs(libs: Library[]): number {
  const all: Record<string, Uint8Array> = {}
  const used = new Set<string>()
  for (const lib of libs) {
    let folder = slug(lib.name || 'library')
    for (let n = 2; used.has(folder); n++) folder = `${slug(lib.name || 'library')}-${n}`
    used.add(folder)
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
