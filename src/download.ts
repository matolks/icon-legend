import { strToU8, zipSync } from 'fflate'
import { exportFiles, slug } from './core/export'
import type { Icon } from './core/model'

/** Hand a file to the browser as a download. */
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
