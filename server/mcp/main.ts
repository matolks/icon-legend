import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { spawn } from 'node:child_process'
import process from 'node:process'
import { deflateSync } from 'node:zlib'
import { handleLine, type Watch } from './protocol'
import { noteClient, readSeen } from '../agents'
import { fileStore, folderStore, type Io } from './store'
import { makeTools, type Launch } from './tools'
import { PORTS } from '../../ports'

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

// open_app: npm run dev in the icon-legend folder this server was built in (server/dist/..).
// Its output is dropped, since stdout here carries protocol messages only.
const appFolder = resolve(dirname(process.argv[1] ?? '.'), '..', '..')
let started = false
const launch: Launch = () => {
  const url = `http://localhost:${PORTS.app}`
  if (!existsSync(join(appFolder, 'package.json'))) throw new Error(`Couldn’t find the icon-legend folder at ${appFolder}. Run npm run dev there, then open ${url}.`)
  const again = started
  if (!started) {
    const win = process.platform === 'win32'
    const child = spawn(win ? 'npm.cmd' : 'npm', ['run', 'dev'], { cwd: appFolder, stdio: 'ignore', detached: true, shell: win })
    child.on('error', (e) => process.stderr.write(`icon-legend MCP: couldn’t start the app: ${e.message}\n`))
    child.unref()
    started = true
  }
  return { url, folder: appFolder, again }
}

// Who connected, for Settings > Agents in the app. Kept in the icon-legend folder, never in the agent's own files.
const seenFile = join(appFolder, '.icon-legend', 'agents-seen.json')
let client = ''
const note = (tools: boolean) => {
  if (!client) return
  try {
    mkdirSync(dirname(seenFile), { recursive: true })
    const seen = readSeen(existsSync(seenFile) ? readFileSync(seenFile, 'utf8') : null)
    io.write(seenFile, JSON.stringify(noteClient(seen, client, tools, new Date().toISOString()), null, 2))
  } catch (e) {
    process.stderr.write(`icon-legend MCP: couldn’t note the client: ${(e as Error).message}\n`)
  }
}
const watch: Watch = {
  client: (name) => {
    client = name
    note(false)
  },
  listed: () => note(true),
}

const tools = makeTools(deflateSync, launch)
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
    const answer = handleLine(line, tools, store, '0.1.0', watch)
    if (answer) process.stdout.write(`${JSON.stringify(answer)}\n`)
  }
})
process.stdin.on('end', () => process.exit(0))
