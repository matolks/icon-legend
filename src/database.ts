import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { svgsFor } from './core/export'
import type { Icon } from './core/model'

export type SavedIcon = { id: string; name: string; svgs: Record<string, string> }
export type DbStatus = 'new' | 'saved' | 'changed'

/** True for keys that must never reach a browser: new-style secret keys and the service_role JWT. */
function isSecret(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  try {
    const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return payload?.role === 'service_role'
  } catch {
    return false
  }
}

/** Why the database can't be used, in words; null when it can. Never includes the values. */
function problemWith(url: string, key: string): string | null {
  if (!url && !key) return 'Neither the project URL nor the key was found.'
  if (!url) return 'The key was found, but not the project URL (VITE_SUPABASE_URL).'
  if (!key) return 'The project URL was found, but not the key (VITE_SUPABASE_PUBLISHABLE_KEY, or VITE_SUPABASE_ANON_KEY).'
  if (!/^https?:\/\//.test(url)) return 'The project URL should start with https://, like https://abcd1234.supabase.co.'
  if (isSecret(key)) return 'That key is a secret (service_role) key, which must never be used in the app. Use the publishable or anon key instead.'
  return null
}

const url = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim()
const key = ((import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ?? '').trim()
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

export function toRow(icon: Icon) {
  return {
    id: icon.id,
    name: icon.name,
    source_size: icon.source,
    svgs: svgsFor(icon),
    data: icon,
    updated_at: new Date().toISOString(),
  }
}

export function statusOf(icon: Icon, saved: SavedIcon | undefined): DbStatus {
  if (!saved) return 'new'
  const now = svgsFor(icon)
  const same =
    saved.name === icon.name &&
    Object.keys(now).length === Object.keys(saved.svgs).length &&
    Object.keys(now).every((s) => now[s] === saved.svgs[s])
  return same ? 'saved' : 'changed'
}

export async function listSaved(): Promise<SavedIcon[]> {
  if (!client) return []
  const { data, error } = await client.from('icons').select('id, name, svgs')
  if (error) throw new Error(error.message)
  return data as SavedIcon[]
}

/** Add icons, or update the ones already stored. Stored as a single all-or-nothing write. */
export async function saveIcons(icons: Icon[]): Promise<void> {
  if (!client) throw new Error('The database is not connected.')
  const { error } = await client.from('icons').upsert(icons.map(toRow), { onConflict: 'id' })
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
    throw new Error('the database didn’t allow it. Run supabase/delete.sql in the Supabase SQL editor to let the app delete icons.')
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
  const { data, error } = await client.from('icons').select('id, name, svgs').eq('id', id).maybeSingle()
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
