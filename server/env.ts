import { existsSync, readFileSync } from 'node:fs'

/**
 * Read server/.env into a plain object. Kept tiny on purpose: KEY=value lines, # comments,
 * optional quotes. Real environment variables win over the file.
 */
export function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq < 1) continue
    const key = line.slice(0, eq).replace(/^export\s+/, '').trim()
    let val = line.slice(eq + 1).trim()
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1)
    out[key] = val
  }
  return out
}

export function loadEnv(file: string, real: Record<string, string | undefined>): Record<string, string> {
  const fromFile = existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}
  const merged: Record<string, string> = { ...fromFile }
  for (const [k, v] of Object.entries(real)) if (v !== undefined && v !== '') merged[k] = v
  return merged
}
