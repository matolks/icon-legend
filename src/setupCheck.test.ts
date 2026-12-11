import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { checkSetup, sqlEditorUrl } from './database'

type Res = { error: { code?: string; message?: string } | null; count?: number | null }

/** Enough of a Supabase client to answer the setup probes, by table and by what's asked. */
function fakeDb(answers: { icons?: Res; libraries?: Res; column?: Res; del?: Res }) {
  const ok: Res = { error: null, count: 0 }
  const deletes: string[] = []
  const db = {
    from(table: string) {
      return {
        select(cols: string) {
          const res = table === 'libraries' ? answers.libraries ?? ok : cols === 'library_id' ? answers.column ?? ok : answers.icons ?? ok
          return Object.assign(Promise.resolve(res), { limit: () => Promise.resolve(res) })
        },
        delete() {
          return { eq: (_c: string, v: string) => (deletes.push(v), Promise.resolve(answers.del ?? ok)) }
        },
      }
    },
  }
  return { db: db as unknown as SupabaseClient, deletes }
}

describe('database setup check', () => {
  it('passes a fully set up database and deletes nothing real', async () => {
    const { db, deletes } = fakeDb({ icons: { error: null, count: 149 }, libraries: { error: null, count: 2 } })
    const r = await checkSetup(db)
    expect(r.ready).toBe(true)
    expect(r.icons).toBe(149)
    expect(r.checks.map((c) => c.what)).toEqual(['Icons table', 'Libraries table', 'Icons grouped by library', 'Delete allowed'])
    expect(deletes).toEqual(['\u0000icon-legend-probe'])
  })

  it('names the step for an older setup: no libraries table, no library_id, no delete grant', async () => {
    const { db } = fakeDb({
      icons: { error: null, count: 149 },
      libraries: { error: { code: 'PGRST205', message: "Could not find the table 'public.libraries'" } },
      column: { error: { code: '42703', message: 'column icons.library_id does not exist' } },
      del: { error: { code: '42501', message: 'permission denied for table icons' } },
    })
    const r = await checkSetup(db)
    expect(r.ready).toBe(false)
    expect(r.icons).toBe(149)
    expect(r.libraries).toBeNull()
    expect(r.checks.filter((c) => !c.ok).map((c) => c.what)).toEqual(['Libraries table', 'Icons grouped by library', 'Delete allowed'])
    expect(r.checks.find((c) => !c.ok)?.fix).toMatch(/schema\.sql again/)
  })

  it('says to run the schema on an empty project', async () => {
    const { db } = fakeDb({ icons: { error: { code: '42P01', message: 'relation "public.icons" does not exist' } }, libraries: { error: { code: '42P01', message: 'relation "public.libraries" does not exist' } } })
    const r = await checkSetup(db)
    expect(r.icons).toBeNull()
    expect(r.checks[0]).toMatchObject({ what: 'Icons table', ok: false })
    expect(r.checks).toHaveLength(2)
  })

  it('throws on a bad key rather than calling it a missing table', async () => {
    const { db } = fakeDb({ icons: { error: { code: '401', message: 'Invalid API key' } } })
    await expect(checkSetup(db)).rejects.toThrow(/Invalid API key/)
  })

  it('links the SQL editor from a project URL', () => {
    expect(sqlEditorUrl('https://abcd1234efgh.supabase.co')).toBe('https://supabase.com/dashboard/project/abcd1234efgh/sql/new')
    expect(sqlEditorUrl('https://db.example.com')).toBeNull()
    expect(sqlEditorUrl('not a url')).toBeNull()
  })
})
