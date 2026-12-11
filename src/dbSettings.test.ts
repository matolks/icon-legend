import { describe, expect, it } from 'vitest'
import { clearDbSettings, isSecret, pickSource, problemWith, readDbSettings, writeDbSettings } from './dbSettings'

const memory = () => {
  const data: Record<string, string> = {}
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), removeItem: (k: string) => void delete data[k] }
}
const jwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`

describe('database settings', () => {
  it('saves a connection, and the browser one wins over .env', () => {
    const kv = memory()
    expect(readDbSettings(kv)).toBeNull()
    writeDbSettings(kv, { url: ' https://abc.supabase.co/ ', key: ' sb_publishable_123 ' })
    const saved = readDbSettings(kv)
    expect(saved).toEqual({ url: 'https://abc.supabase.co', key: 'sb_publishable_123' })
    expect(pickSource(saved, 'https://env.supabase.co', 'k').from).toBe('browser')
    clearDbSettings(kv)
    expect(pickSource(readDbSettings(kv), 'https://env.supabase.co', 'k')).toMatchObject({ from: 'env', url: 'https://env.supabase.co' })
    expect(pickSource(null, '', '').from).toBe('none')
  })

  it('refuses secret keys and bad URLs', () => {
    const kv = memory()
    expect(isSecret('sb_secret_abc')).toBe(true)
    expect(isSecret(jwt('service_role'))).toBe(true)
    expect(isSecret(jwt('anon'))).toBe(false)
    expect(() => writeDbSettings(kv, { url: 'https://abc.supabase.co', key: 'sb_secret_abc' })).toThrow(/secret/)
    expect(() => writeDbSettings(kv, { url: 'abc.supabase.co', key: 'sb_publishable_1' })).toThrow(/https/)
    expect(readDbSettings(kv)).toBeNull()
    expect(problemWith('https://a.supabase.co', jwt('anon'))).toBeNull()
  })

  it('ignores a broken saved value', () => {
    const kv = memory()
    kv.setItem('icon-legend.database.v1', '{nope')
    expect(readDbSettings(kv)).toBeNull()
  })
})
