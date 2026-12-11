import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { svgsFor } from './core/export'
import type { Icon, Library, LibraryStyle } from './core/model'
import { DEFAULT_ID } from './libraries'
import { pickSource, problemWith, readDbSettings } from './dbSettings'

export type SavedIcon = { id: string; name: string; svgs: Record<string, string>; tags?: string[] | null }
export type DbStatus = 'new' | 'saved' | 'changed'

const envUrl = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim()
const envKey = ((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim()
/** Where the connection came from: Settings in this browser, .env, or nowhere. */
export const databaseSource = pickSource(typeof localStorage === 'undefined' ? null : readDbSettings(localStorage), envUrl, envKey)
const { url, key } = databaseSource
export const databaseProblem = problemWith(url, key)

function connect(): SupabaseClient | null {
  if (databaseProblem) return null
  try {
    return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  } catch {
    return null // a malformed URL should not take the editor down with it
  }
}

const client = connect()
export const databaseReady = client !== null

export function toRow(icon: Icon, style?: LibraryStyle) {
  return {
    id: icon.id,
    name: icon.name,
    source_size: icon.source,
    svgs: svgsFor(icon, style),
    data: icon,
    updated_at: new Date().toISOString(),
  }
}

/** Tags count as changed only when the set differs; order doesn't matter. Old rows read with no tags. */
function sameTags(a: string[] | undefined, b: string[] | null | undefined): boolean {
  if (b === undefined) return true // a read that didn't fetch tags can't tell
  const x = [...(a ?? [])].sort()
  const y = [...(b ?? [])].sort()
  return x.length === y.length && x.every((t, i) => t === y[i])
}

export function statusOf(icon: Icon, saved: SavedIcon | undefined, style?: LibraryStyle): DbStatus {
  if (!saved) return 'new'
  const now = svgsFor(icon, style)
  const same =
    saved.name === icon.name &&
    sameTags(icon.tags, saved.tags) &&
    Object.keys(now).length === Object.keys(saved.svgs).length &&
    Object.keys(now).every((s) => now[s] === saved.svgs[s])
  return same ? 'saved' : 'changed'
}

/**
 * Whether the database has run supabase/schema.sql. Without it there is one shared table,
 * which belongs to the default library ("My icons"), and other libraries can't be saved.
 */
let libraryColumn: Promise<boolean> | null = null
function hasLibraries(): Promise<boolean> {
  if (!client) return Promise.resolve(false)
  libraryColumn ??= Promise.resolve(client.from('icons').select('library_id').limit(1)).then(({ error }) => {
    if (!error) return true
    if (error.code === '42703' || /library_id/.test(error.message)) return false
    libraryColumn = null // some other failure: ask again next time
    throw new Error(error.message)
  })
  return libraryColumn
}

export const NEEDS_LIBRARIES_SQL = 'To save more than one library, run supabase/schema.sql in the Supabase SQL editor first.'

/** The open library's icons in the database. */
export async function listSaved(libraryId: string): Promise<SavedIcon[]> {
  if (!client) return []
  const split = await hasLibraries()
  if (!split && libraryId !== DEFAULT_ID) return []
  const q = client.from('icons').select('id, name, svgs, tags:data->tags')
  const { data, error } = await (split ? q.eq('library_id', libraryId) : q)
  if (error) throw new Error(error.message)
  return data as SavedIcon[]
}

/**
 * Add icons to the library's rows, or update the ones already stored, in one all-or-nothing
 * write. The library's own row (name, style, tag colours) is written first. An icon stored
 * under another library is refused rather than moved, so one library never quietly takes
 * another's icon.
 */
export async function saveIcons(icons: Icon[], library: Library): Promise<void> {
  if (!client) throw new Error('The database is not connected.')
  const libraryId = library.id ?? DEFAULT_ID
  const split = await hasLibraries()
  if (!split) {
    if (libraryId !== DEFAULT_ID) throw new Error(NEEDS_LIBRARIES_SQL)
    const { error } = await client.from('icons').upsert(icons.map((i) => toRow(i, library.style)), { onConflict: 'id' })
    if (error) throw new Error(error.message)
    return
  }
  const lib = { id: libraryId, name: library.name || 'My icons', style: library.style ?? {}, tag_colors: library.tagColors ?? {}, updated_at: new Date().toISOString() }
  const { error: libError } = await client.from('libraries').upsert(lib, { onConflict: 'id' })
  if (libError) throw new Error(libError.message)

  const ids = icons.map((i) => i.id)
  const { data: elsewhere, error: findError } = await client.from('icons').select('id, name').in('id', ids).neq('library_id', libraryId)
  if (findError) throw new Error(findError.message)
  if (elsewhere?.length) {
    const names = elsewhere.map((r) => r.name || r.id).slice(0, 3).join(', ')
    throw new Error(`${names}${elsewhere.length > 3 ? ' and others' : ''} ${elsewhere.length === 1 ? 'is' : 'are'} saved in another library. Duplicate the icon to keep a copy here.`)
  }
  const { error } = await client.from('icons').upsert(icons.map((i) => ({ ...toRow(i, library.style), library_id: libraryId })), { onConflict: 'id' })
  if (error) throw new Error(error.message)
}

/**
 * Remove icons from the database. Supabase reports a delete its policies block as "nothing
 * deleted" rather than an error, so ask for the deleted rows back and check.
 */
export async function deleteIcons(ids: string[]): Promise<void> {
  if (!client) throw new Error('The database is not connected.')
  const { data, error } = await client.from('icons').delete().in('id', ids).select('id')
  if (error) throw new Error(error.message)
  if ((data?.length ?? 0) < ids.length) {
    throw new Error('the database didn’t allow it. Run supabase/schema.sql in the Supabase SQL editor to let the app delete icons.')
  }
}

/** Whether these icons are stored in the database. */
export async function savedIds(ids: string[]): Promise<Set<string>> {
  if (!client || !ids.length) return new Set()
  const { data, error } = await client.from('icons').select('id').in('id', ids)
  if (error) throw new Error(error.message)
  return new Set((data ?? []).map((r) => r.id as string))
}

/** One stored icon's finished SVGs, to tell whether the copy being edited has changed. */
export async function getSaved(id: string): Promise<SavedIcon | null> {
  if (!client) return null
  const { data, error } = await client.from('icons').select('id, name, svgs, tags:data->tags').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as SavedIcon | null) ?? null
}

/** The editable icon as it was saved, to revert to. */
export async function loadSaved(id: string): Promise<Icon | null> {
  if (!client) return null
  const { data, error } = await client.from('icons').select('data').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return ((data as { data: Icon } | null)?.data as Icon) ?? null
}

/** A library in the database, with the ids of its icons so a copy here can tell what it's missing. */
export type RemoteLibrary = { id: string; name: string; count: number; ids: string[] }

/** The libraries in the database, with how many icons each holds. Empty before schema.sql. */
export async function listLibraries(): Promise<RemoteLibrary[]> {
  if (!client || !(await hasLibraries())) return []
  const [{ data: libs, error }, { data: rows, error: rowError }] = await Promise.all([
    client.from('libraries').select('id, name').order('name'),
    client.from('icons').select('id, library_id'),
  ])
  if (error || rowError) throw new Error((error ?? rowError)!.message)
  const ids = new Map<string, string[]>()
  for (const r of rows ?? []) ids.set(r.library_id, [...(ids.get(r.library_id) ?? []), r.id])
  return (libs ?? []).map((l) => ({ id: l.id, name: l.name, count: ids.get(l.id)?.length ?? 0, ids: ids.get(l.id) ?? [] }))
}

/** A library from the database, whole, to keep a working copy of in this browser. */
export async function loadLibrary(id: string): Promise<Library> {
  if (!client) throw new Error('The database is not connected.')
  const [{ data: lib, error }, { data: rows, error: rowError }] = await Promise.all([
    client.from('libraries').select('id, name, style, tag_colors').eq('id', id).maybeSingle(),
    client.from('icons').select('data').eq('library_id', id).order('name'),
  ])
  if (error || rowError) throw new Error((error ?? rowError)!.message)
  if (!lib) throw new Error('That library is no longer in the database.')
  const icons = (rows ?? []).map((r) => r.data as Icon).filter((i) => i?.id && i.variants)
  if (!icons.length) throw new Error(`“${lib.name}” has no icons in the database yet.`)
  return { id: lib.id, name: lib.name, style: lib.style ?? undefined, tagColors: lib.tag_colors ?? undefined, icons }
}

/**
 * Delete a library from the database with all its icons. Icons go first, because the database
 * won't drop a library that still holds any. Each step checks the rows it got back, since a
 * blocked delete comes back empty rather than as an error. "My icons" can't be deleted.
 */
export async function deleteRemoteLibrary(id: string): Promise<number> {
  if (!client) throw new Error('The database is not connected.')
  if (id === DEFAULT_ID) throw new Error('“My icons” stays in the database. Delete its icons instead.')
  const blocked = 'the database didn’t allow it. Run supabase/schema.sql in the Supabase SQL editor to let the app delete libraries.'
  const { count, error: countError } = await client.from('icons').select('id', { count: 'exact', head: true }).eq('library_id', id)
  if (countError) throw new Error(countError.message)
  const { data: gone, error } = await client.from('icons').delete().eq('library_id', id).select('id')
  if (error) throw new Error(error.message)
  if ((gone?.length ?? 0) < (count ?? 0)) throw new Error(blocked)
  const { data: lib, error: libError } = await client.from('libraries').delete().eq('id', id).select('id')
  if (libError) throw new Error(libError.message)
  if (!lib?.length) throw new Error(blocked)
  return gone?.length ?? 0
}

/**
 * Try a URL and key without saving them: can the app read icons, and are libraries set up?
 * Returns how many icons and libraries it can see, or why not.
 */
export type SetupCheck = { what: string; ok: boolean; fix?: string }
export type SetupReport = { icons: number | null; libraries: number | null; checks: SetupCheck[]; ready: boolean }

const RUN_SCHEMA = 'Run supabase/schema.sql again in the SQL editor (step 2). It keeps your rows.'
const missing = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42P01' || e.code === 'PGRST205' || /does not exist|could not find the table/i.test(e.message ?? ''))
const noColumn = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42703' || e.code === 'PGRST204' || /column .* does not exist/i.test(e.message ?? ''))
const denied = (e: { code?: string; message?: string } | null) => !!e && (e.code === '42501' || /permission denied/i.test(e.message ?? ''))

/**
 * Reads the database without changing it and says what's set up and what isn't, each with the
 * step that fixes it. The delete probe targets an id no icon can have, so it removes nothing.
 */
export async function checkSetup(db: SupabaseClient): Promise<SetupReport> {
  const icons = await db.from('icons').select('id', { count: 'exact', head: true })
  if (icons.error && !missing(icons.error)) throw new Error(icons.error.message || 'Couldn’t reach the database. Check the URL and key.')
  const checks: SetupCheck[] = []
  const hasIcons = !icons.error
  checks.push({ what: 'Icons table', ok: hasIcons, fix: hasIcons ? undefined : 'Run supabase/schema.sql in the SQL editor (step 2).' })

  const libs = await db.from('libraries').select('id', { count: 'exact', head: true })
  if (libs.error && !missing(libs.error)) throw new Error(libs.error.message)
  checks.push({ what: 'Libraries table', ok: !libs.error, fix: libs.error ? RUN_SCHEMA : undefined })

  if (hasIcons) {
    const col = await db.from('icons').select('library_id').limit(0)
    if (col.error && !noColumn(col.error)) throw new Error(col.error.message)
    checks.push({ what: 'Icons grouped by library', ok: !col.error, fix: col.error ? RUN_SCHEMA : undefined })

    const del = await db.from('icons').delete().eq('id', '\u0000icon-legend-probe')
    if (del.error && !denied(del.error)) throw new Error(del.error.message)
    checks.push({ what: 'Delete allowed', ok: !del.error, fix: del.error ? RUN_SCHEMA : undefined })
  }
  return { icons: hasIcons ? icons.count ?? 0 : null, libraries: libs.error ? null : libs.count ?? 0, checks, ready: checks.every((c) => c.ok) }
}

export async function testConnection(testUrl: string, testKey: string): Promise<SetupReport> {
  const problem = problemWith(testUrl.trim(), testKey.trim())
  if (problem) throw new Error(problem)
  let db: SupabaseClient
  try {
    db = createClient(testUrl.trim(), testKey.trim(), { auth: { persistSession: false, autoRefreshToken: false } })
  } catch (e) {
    throw new Error(`That URL doesn’t work: ${(e as Error).message}`)
  }
  return checkSetup(db)
}

/** The Supabase SQL editor for a project, from its URL (abcd1234.supabase.co gives abcd1234). Null for a custom domain. */
export function sqlEditorUrl(projectUrl: string): string | null {
  try {
    const m = new URL(projectUrl).host.match(/^([a-z0-9]{8,40})\.supabase\.(co|in)$/)
    return m ? `https://supabase.com/dashboard/project/${m[1]}/sql/new` : null
  } catch {
    return null
  }
}
