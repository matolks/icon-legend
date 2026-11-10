import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { svgsFor } from './export'
import type { Icon } from './model'

export type SavedIcon = { id: string; name: string; svgs: Record<string, string> }
export type DbStatus = 'new' | 'saved' | 'changed'

function connect(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined
  if (!url || !key) return null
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
