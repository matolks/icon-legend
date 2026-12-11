import { beforeAll, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

const memory = () => {
  const data: Record<string, string> = {}
  return { data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => void (data[k] = v), removeItem: (k: string) => void delete data[k], clear: () => {}, key: () => null, length: 0 }
}

beforeAll(() => {
  Object.assign(globalThis, { localStorage: memory(), sessionStorage: memory() })
})

describe('screens', () => {
  it('lists libraries with the default one marked', async () => {
    const { Libraries } = await import('./Libraries')
    const html = renderToStaticMarkup(<Libraries onOpen={() => {}} onSettings={() => {}} />)
    expect(html).toContain('My icons')
    expect(html).toContain('default')
    expect(html).toContain('New library')
  })

  it('shows the database and agent settings with no key box for the agent', async () => {
    const { Settings } = await import('./Settings')
    const html = renderToStaticMarkup(<Settings onOpen={() => {}} />)
    expect(html).toContain('Project URL')
    expect(html).toContain('Publishable key')
    expect(html).toContain('server/.env')
    expect(html.match(/<input/g)).toHaveLength(2)
  })
})
