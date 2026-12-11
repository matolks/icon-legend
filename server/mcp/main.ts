import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { deflateSync } from 'node:zlib'
import { libraryToFile, parseLibraryFile } from '../../src/core/libraryFile'
import { newIcon, type Library } from '../../src/core/model'
import { handleLine } from './protocol'
import { makeTools, type Store } from './tools'

/**
 * Icon Legend as an MCP server over stdio, working on a library file (the same file Home's
 * "Save library file" writes and "Load…" reads).
 *
 *   npm run mcp:build
 *   claude mcp add icon-legend -- node /path/to/icon-legend/server/dist/mcp.mjs --library /path/to/library.json
 *
 * The library comes from --library, else ICON_LEGEND_LIBRARY, else ./icon-library.json, which
 * is made when missing. stdout carries protocol messages only; notes go to stderr.
 */

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}
const path = resolve(arg('library') ?? process.env.ICON_LEGEND_LIBRARY ?? 'icon-library.json')

const store: Store = {
  read(): Library {
    if (!existsSync(path)) return { name: 'My icons', icons: [] }
    return parseLibraryFile(readFileSync(path, 'utf8'))
  },
  write(lib: Library) {
    // Write beside it, then swap, so the app or another reader never sees half a file.
    const tmp = `${path}.tmp`
    writeFileSync(tmp, libraryToFile(lib.icons.length ? lib : { ...lib, icons: [newIcon()] }))
    renameSync(tmp, path)
  },
}

const tools = makeTools(deflateSync)
const decoder = new TextDecoder()
let buffer = ''

process.stderr.write(`icon-legend MCP: library ${path}\n`)
process.stdin.on('data', (chunk) => {
  buffer += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true })
  let nl: number
  while ((nl = buffer.indexOf('\n')) >= 0) {
    const line = buffer.slice(0, nl).trim()
    buffer = buffer.slice(nl + 1)
    if (!line) continue
    const answer = handleLine(line, tools, store, '0.1.0')
    if (answer) process.stdout.write(`${JSON.stringify(answer)}\n`)
  }
})
process.stdin.on('end', () => process.exit(0))
