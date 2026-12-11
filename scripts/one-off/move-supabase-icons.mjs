#!/usr/bin/env node
/**
 * ONE-OFF. Moves every icon already in Supabase into a library of its own. Run it once, check
 * the result, then delete this file; nothing in the app uses it.
 *
 *   node scripts/one-off/move-supabase-icons.mjs --name "Supabase set"            dry run
 *   node scripts/one-off/move-supabase-icons.mjs --name "Supabase set" --apply    do it
 *
 * Optional: --local my-icons.json   a library file saved from the app (Home > Save library
 *           file), to compare with what's in the database. Nothing is changed because of it.
 *
 * Before: run supabase/libraries.sql in the Supabase SQL editor.
 * Reads the project URL and publishable/anon key from .env, the same ones the app uses.
 *
 * What it does:
 *   - always writes a backup of every icons row to backups/icons-<time>.json first
 *   - always writes the same change as SQL to backups/move-<time>.sql, if you'd rather paste
 *     that into the SQL editor yourself
 *   - with --apply: adds one libraries row and sets library_id on every row still in the
 *     default library (everything saved before libraries existed).
 *     Names, ids, svgs and data are not touched, and nothing is deleted.
 *   - then reads the rows back and checks each one's svgs and data against the backup.
 */
import { createClient } from '@supabase/supabase-js'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const opt = (name) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}
const die = (msg) => {
  console.error(`\n${msg}\n`)
  process.exit(1)
}

const name = opt('name')
if (!name) die('Say what to call the library: --name "Supabase set"')
const apply = flag('apply')
const localFile = opt('local')

// The same variable names vite.config.ts accepts.
const env = {}
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2')
  }
}
const pick = (names) => names.map((n) => process.env[n] || env[n]).find(Boolean)
const url = pick(['VITE_SUPABASE_URL', 'SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'PUBLIC_SUPABASE_URL'])
const key = pick(['VITE_SUPABASE_PUBLISHABLE_KEY', 'VITE_SUPABASE_ANON_KEY', 'VITE_SUPABASE_KEY', 'SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_ANON_KEY', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'PUBLIC_SUPABASE_ANON_KEY'])
if (!url || !key) die('No Supabase URL or key found in .env.')

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

// 1. Read everything, in pages.
const rows = []
for (let from = 0; ; from += 500) {
  const { data, error } = await db.from('icons').select('*').order('id').range(from, from + 499)
  if (error) die(`Couldn't read icons: ${error.message}`)
  rows.push(...data)
  if (data.length < 500) break
}
if (!rows.length) die('The icons table is empty. Nothing to move.')
if (!('library_id' in rows[0])) die('The icons table has no library_id column yet. Run supabase/libraries.sql in the Supabase SQL editor first.')
const all = rows

// 2. Back up before anything else.
const stamp = new Date().toISOString().replace(/[:.]/g, '-')
mkdirSync('backups', { recursive: true })
const backupPath = `backups/icons-${stamp}.json`
writeFileSync(backupPath, JSON.stringify(all, null, 1))

// Only rows saved before libraries existed move; anything already in another library stays put.
rows.splice(0, rows.length, ...all.filter((r) => r.library_id === 'default'))
if (!rows.length) die(`Nothing to move: no icons are left in the default library. Backup: ${backupPath}`)

// 3. The library: a new id, and a style from the rows (the most used stroke at each size).
const id = randomBytes(4).toString('hex')
const counts = {}
for (const r of rows) {
  for (const [size, v] of Object.entries(r.data?.variants ?? {})) {
    if (typeof v?.strokeWidth !== 'number') continue
    counts[size] ??= {}
    counts[size][v.strokeWidth] = (counts[size][v.strokeWidth] ?? 0) + 1
  }
}
const strokes = Object.fromEntries(Object.entries(counts).map(([size, c]) => [size, Number(Object.entries(c).sort((a, b) => b[1] - a[1])[0][0])]))
const sizes = Object.keys(strokes).map(Number).sort((a, b) => a - b)
const style = { sizes, strokes }
const byLibrary = all.reduce((m, r) => ((m[r.library_id] = (m[r.library_id] ?? 0) + 1), m), {})

// 4. The same change as SQL, to read or to run by hand.
const q = (s) => `'${String(s).replace(/'/g, "''")}'`
const sqlPath = `backups/move-${stamp}.sql`
writeFileSync(
  sqlPath,
  [
    `-- Moves ${rows.length} icons into a new library ${q(name)} (id ${id}). Changes nothing else.`,
    'begin;',
    `insert into public.libraries (id, name, style) values (${q(id)}, ${q(name)}, ${q(JSON.stringify(style))}::jsonb);`,
    `update public.icons set library_id = ${q(id)} where id in (${rows.map((r) => q(r.id)).join(', ')});`,
    `select count(*) as moved from public.icons where library_id = ${q(id)}; -- expect ${rows.length}`,
    'commit;',
    '',
  ].join('\n'),
)

// 5. Compare with a local library file, if given.
let compare = ''
if (localFile) {
  const raw = JSON.parse(readFileSync(localFile, 'utf8'))
  const local = new Map(((raw.library ?? raw).icons ?? []).map((i) => [i.id, i]))
  const same = [], differ = [], dbOnly = []
  for (const r of rows) {
    const l = local.get(r.id)
    if (!l) dbOnly.push(r.name)
    else if (JSON.stringify(l.variants) === JSON.stringify(r.data?.variants) && l.name === r.name) same.push(r.name)
    else differ.push(r.name)
  }
  const ids = new Set(rows.map((r) => r.id))
  const localOnly = [...local.values()].filter((i) => !ids.has(i.id)).map((i) => i.name || i.id)
  const list = (xs) => (xs.length ? `: ${xs.slice(0, 12).join(', ')}${xs.length > 12 ? ', …' : ''}` : '')
  compare = [
    `Compared with ${localFile}:`,
    `  in both, the same:      ${same.length}`,
    `  in both, different:     ${differ.length}${list(differ)}`,
    `  only in the database:   ${dbOnly.length}${list(dbOnly)}`,
    `  only in the local file: ${localOnly.length}${list(localOnly)}`,
    '  (For "different", pick which copy you keep in the app afterwards. This script decides nothing.)',
  ].join('\n')
}

console.log(`
${all.length} icons in the database, ${rows.length} to move. By library now: ${JSON.stringify(byLibrary)}
New library: "${name}" (id ${id})
Style from the rows: sizes ${sizes.join(', ')}; strokes ${JSON.stringify(strokes)}
Backup:  ${backupPath}
As SQL:  ${sqlPath}
${compare}`)

if (!apply) {
  console.log('Dry run: nothing changed. Add --apply to move them, or run the SQL file yourself.\n')
  process.exit(0)
}

// 6. Apply: the library row, then library_id in batches.
const { error: libError } = await db.from('libraries').insert({ id, name, style })
if (libError) die(`Couldn't add the library: ${libError.message}`)
for (let i = 0; i < rows.length; i += 200) {
  const ids = rows.slice(i, i + 200).map((r) => r.id)
  const { error } = await db.from('icons').update({ library_id: id }).in('id', ids)
  if (error) die(`Stopped after ${i} icons: ${error.message}. The backup is ${backupPath}; rerunning with a new name is safe.`)
}

// 7. Check every row against the backup.
const after = []
for (let from = 0; ; from += 500) {
  const { data, error } = await db.from('icons').select('id, library_id, svgs, data').eq('library_id', id).order('id').range(from, from + 499)
  if (error) die(`Moved, but couldn't read back to check: ${error.message}`)
  after.push(...data)
  if (data.length < 500) break
}
const before = new Map(rows.map((r) => [r.id, r]))
const changed = after.filter((r) => JSON.stringify(r.svgs) !== JSON.stringify(before.get(r.id)?.svgs) || JSON.stringify(r.data) !== JSON.stringify(before.get(r.id)?.data))
console.log(`Moved ${after.length} of ${rows.length}. ${changed.length ? `${changed.length} rows differ from the backup: ${changed.map((r) => r.id).join(', ')}` : 'Every svgs and data matches the backup.'}`)
console.log(`In the app: Home > library menu > From the database > "${name}".\n`)
if (after.length !== rows.length || changed.length) process.exit(1)
