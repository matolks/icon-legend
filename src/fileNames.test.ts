import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const SKIP = new Set(['node_modules', 'dist', '.git', '.icon-legend', 'backups'])

/** Every file under a folder, as paths from the repo root. node_modules, dist and .git are left out. */
function filesIn(dir: string): string[] {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return [dir] // a file, not a folder
  }
  return names.filter((n) => !SKIP.has(n)).flatMap((n) => filesIn(dir === '.' ? n : `${dir}/${n}`))
}

const all = filesIn('.')
const code = all.filter((p) => /\.(ts|tsx|mts|mjs|js)$/.test(p) && !p.endsWith('.d.ts'))

/** Whether a path exists with exactly this casing, checked one folder at a time. */
function existsExactly(path: string): boolean {
  const parts = path.split('/')
  let dir = '.'
  for (const part of parts) {
    let names: string[]
    try {
      names = readdirSync(dir)
    } catch {
      return false
    }
    if (!names.includes(part)) return false
    dir = dir === '.' ? part : `${dir}/${part}`
  }
  return true
}

/** Turns "./a/../b" into "b", from the folder of the importing file. */
function resolvePath(from: string, spec: string): string {
  const out = from.split('/').slice(0, -1)
  for (const part of spec.split('/')) {
    if (part === '.' || part === '') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

describe('file names', () => {
  // macOS disks ignore case, so FirstRun.tsx and firstRun.ts fight over the same name there.
  it('has no two paths anywhere in the repo that differ only by case', () => {
    const seen = new Map<string, string>()
    const clashes: string[] = []
    // Folders count too: src/Core and src/core would be one folder on a Mac.
    const paths = new Set(all.flatMap((p) => p.split('/').map((_, i, a) => a.slice(0, i + 1).join('/'))))
    for (const path of paths) {
      const other = seen.get(path.toLowerCase())
      if (other && other !== path) clashes.push(`${other} and ${path}`)
      else seen.set(path.toLowerCase(), path)
    }
    expect(clashes).toEqual([])
  })

  it('has no two code files in a folder that differ only by case or extension', () => {
    const seen = new Map<string, string>()
    const clashes: string[] = []
    for (const path of code) {
      const key = path.replace(/\.[^./]+$/, '').toLowerCase()
      const other = seen.get(key)
      if (other) clashes.push(`${other} and ${path}`)
      else seen.set(key, path)
    }
    expect(clashes).toEqual([])
  })

  // An import in the wrong case works on Linux and Windows and breaks on a case-sensitive
  // disk, or the other way round; either way it should match the file exactly.
  it('imports every local file with the same casing it has on disk', () => {
    const wrong: string[] = []
    for (const file of code) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
        const target = resolvePath(file, m[1].replace(/\?.*$/, ''))
        const tries = [target, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`, `${target}/index.tsx`]
        if (!tries.some(existsExactly)) wrong.push(`${file}: ${m[1]}`)
      }
    }
    expect(wrong).toEqual([])
  })
})
