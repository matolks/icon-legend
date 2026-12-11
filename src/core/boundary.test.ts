import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// src/core is shared by the app, the agent server and the MCP server, so it must not reach
// for React, the DOM download helpers or anything else outside the folder.
const FILES = ['model', 'geometry', 'shapes', 'boolean', 'guideRules', 'export', 'render', 'libraryFile', 'mark', 'ops', 'checks']

describe('core boundary', () => {
  it('imports only core files and plain libraries', () => {
    for (const f of FILES) {
      const src = readFileSync(`src/core/${f}.ts`, 'utf8')
      const from = [...src.matchAll(/from '([^']+)'/g)].map((m) => m[1])
      const bad = from.filter((p) => p.startsWith('..') || p === 'react' || p === 'react-dom' || p.startsWith('@supabase'))
      expect(bad, `${f}.ts`).toEqual([])
    }
  })
})
