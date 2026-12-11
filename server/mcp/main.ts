import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'
import { deflateSync } from 'node:zlib'
import { handleLine } from './protocol'
import { fileStore, folderStore, type Io } from './store'
import { makeTools } from './tools'

/**
 * Icon Legend as an MCP server over stdio, working on library files: the ones Export on the
 * Libraries screen writes and Import reads.
 *
 *   npm run mcp:build
 *   claude mcp add icon-legend -- node /path/to/icon-legend/server/dist/mcp.mjs --library /path/to/icons.json
 *
 * --library is one file holding one library or several. --libraries is a folder with one library
 * file each. Else ICON_LEGEND_LIBRARIES (a folder) or ICON_LEGEND_LIBRARY (a file), else
 * ./icon-library.json, made when missing. stdout carries protocol messages only; notes go to stderr.
 */

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`)
  return i >= 0 ? process.argv[i + 1] : undefined
}

const io: Io = {
  exists: existsSync,
  read: (p) => readFileSync(p, 'utf8'),
  // Write beside it, then swap, so the app or another reader never sees half a file.
  write: (p, t) => {
    writeFileSync(`${p}.tmp`, t)
    renameSync(`${p}.tmp`, p)
  },
  list: (d) => (existsSync(d) ? readdirSync(d) : []),
}

const folder = arg('libraries') ?? (arg('library') ? undefined : process.env.ICON_LEGEND_LIBRARIES)
const path = resolve(folder ?? arg('library') ?? process.env.ICON_LEGEND_LIBRARY ?? 'icon-library.json')
if (folder) mkdirSync(path, { recursive: true })
const store = folder ? folderStore(path, io) : fileStore(path, io)

const tools = makeTools(deflateSync)
const decoder = new TextDecoder()
let buffer = ''

process.stderr.write(`icon-legend MCP: ${folder ? 'libraries in' : 'library file'} ${path}\n`)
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
