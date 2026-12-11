// npm run dev: the app and the agent helper together, so the Ask, Regenerate and Generate
// buttons work without a second terminal. Stop with Ctrl+C; both stop. The app keeps running
// if the helper can't start (say it's already running in another terminal).
import { spawn } from 'node:child_process'
import process from 'node:process'

const win = process.platform === 'win32'
const npm = win ? 'npm.cmd' : 'npm'
const kids = []

function start(name, args, { keepGoing }) {
  // Its own process group, so stopping it also stops what npm started under it.
  const child = spawn(npm, args, { stdio: ['ignore', 'pipe', 'pipe'], env: process.env, detached: !win, shell: win })
  const tag = `[${name}] `
  const pipe = (from, to) => {
    let rest = ''
    from.setEncoding('utf8')
    from.on('data', (chunk) => {
      const lines = (rest + chunk).split('\n')
      rest = lines.pop()
      for (const line of lines) to.write(name === 'app' ? `${line}\n` : `${tag}${line}\n`)
    })
  }
  pipe(child.stdout, process.stdout)
  pipe(child.stderr, process.stderr)
  child.on('exit', (code) => {
    if (keepGoing) {
      if (code) process.stderr.write(`${tag}stopped (exit ${code}). The app still runs; the buttons need the helper.\n`)
      return
    }
    stop(code ?? 0)
  })
  kids.push(child)
}

function stop(code) {
  for (const k of kids) {
    if (k.exitCode !== null) continue
    try {
      if (win) k.kill()
      else process.kill(-k.pid, 'SIGTERM')
    } catch {
      // already gone
    }
  }
  process.exit(code)
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

start('helper', ['run', '--silent', 'agent'], { keepGoing: true })
start('app', ['run', '--silent', 'dev:app', '--', ...process.argv.slice(2)], { keepGoing: false })
