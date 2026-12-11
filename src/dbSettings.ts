import type { KV } from './libraries'

/**
 * Where the app finds Supabase: a URL and publishable key saved in this browser from Settings,
 * or else VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY from .env. The publishable key is
 * meant to be public, so keeping it in the browser is fine. Secret keys are refused either way.
 */

export const DB_KEY = 'icon-legend.database.v1'
export type DbSettings = { url: string; key: string }
export type DbSource = { url: string; key: string; from: 'browser' | 'env' | 'none' }

/** True for keys that must never reach a browser: new-style secret keys and the service_role JWT. */
export function isSecret(key: string): boolean {
  if (key.startsWith('sb_secret_')) return true
  try {
    const payload = JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return payload?.role === 'service_role'
  } catch {
    return false
  }
}

/** Why the database can't be used, in words; null when it can. Never includes the values. */
export function problemWith(url: string, key: string): string | null {
  if (!url && !key) return 'No project URL or key yet. Add them in Settings, or in .env.'
  if (!url) return 'The key was found, but not the project URL.'
  if (!key) return 'The project URL was found, but not the publishable key.'
  if (!/^https?:\/\//.test(url)) return 'The project URL should start with https://, like https://abcd1234.supabase.co.'
  if (isSecret(key)) return 'That key is a secret (service_role) key, which must never be used in the app. Use the publishable or anon key instead.'
  return null
}

export function readDbSettings(kv: KV): DbSettings | null {
  try {
    const s = JSON.parse(kv.getItem(DB_KEY) ?? 'null') as DbSettings | null
    return s && typeof s.url === 'string' && typeof s.key === 'string' && s.url && s.key ? s : null
  } catch {
    return null
  }
}

/** Save the connection for this browser. Refuses anything problemWith would. */
export function writeDbSettings(kv: KV, s: DbSettings) {
  const clean = { url: s.url.trim().replace(/\/+$/, ''), key: s.key.trim() }
  const problem = problemWith(clean.url, clean.key)
  if (problem) throw new Error(problem)
  kv.setItem(DB_KEY, JSON.stringify(clean))
}

export const clearDbSettings = (kv: KV) => kv.removeItem(DB_KEY)

/** The browser's saved connection wins; .env is the fallback. */
export function pickSource(saved: DbSettings | null, envUrl: string, envKey: string): DbSource {
  if (saved) return { ...saved, from: 'browser' }
  if (envUrl || envKey) return { url: envUrl, key: envKey, from: 'env' }
  return { url: '', key: '', from: 'none' }
}
