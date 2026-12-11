import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** Every file under a folder, as paths from the repo root. node_modules and dist are left out. */
function filesIn(dir: string): string[] {
  let names: string[]
  try {
    names = readdirSync(dir)
  } catch {
    return [dir] // a file, not a folder
  }
  return names.filter((n) => n !== 'node_modules' && n !== 'dist').flatMap((n) => filesIn(`${dir}/${n}`))
}

describe('file names', () => {
  // macOS disks ignore case, so FirstRun.tsx and firstRun.ts fight over the same import there.
  it('has no two files in a folder that differ only by case or extension', () => {
    const seen = new Map<string, string>()
    const clashes: string[] = []
    for (const path of ['src', 'server', 'scripts'].flatMap(filesIn)) {
      const slash = path.lastIndexOf('/')
      const key = `${path.slice(0, slash)}/${path.slice(slash + 1).replace(/\.[^.]+$/, '')}`.toLowerCase()
      const other = seen.get(key)
      if (other) clashes.push(`${other} and ${path}`)
      else seen.set(key, path)
    }
    expect(clashes).toEqual([])
  })
})
