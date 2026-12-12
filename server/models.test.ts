import { describe, expect, it } from 'vitest'
import { effectiveModels, MODEL_OPTIONS, modelLabel, validModel } from './models'

describe('models for the app buttons', () => {
  it('lets server/.env win, then the saved pick, then each tool’s default', () => {
    expect(effectiveModels({}, {}).models).toEqual({ api: '', claude: '', codex: '' })
    const saved = effectiveModels({}, { api: 'claude-sonnet-5-5', claude: 'opus', codex: 'my-model' })
    expect(saved.models).toEqual({ api: 'claude-sonnet-5-5', claude: 'opus', codex: 'my-model' })
    expect(saved.modelFixed).toEqual({ api: false, claude: false, codex: false })
    const env = effectiveModels({ ICON_AGENT_CLAUDE_MODEL: 'sonnet' }, { claude: 'opus' })
    expect(env.models.claude).toBe('sonnet')
    expect(env.modelFixed.claude).toBe(true)
  })

  it('keeps ICON_AGENT_MODEL as a fallback for Claude Code, but a pick here beats it', () => {
    expect(effectiveModels({ ICON_AGENT_MODEL: 'claude-haiku-5-5' }, {}).models).toMatchObject({ api: 'claude-haiku-5-5', claude: 'claude-haiku-5-5' })
    const picked = effectiveModels({ ICON_AGENT_MODEL: 'claude-haiku-5-5' }, { claude: '' })
    expect(picked.models.claude).toBe('')
    expect(picked.modelFixed).toMatchObject({ api: true, claude: false })
  })

  it('takes model names and refuses anything else', () => {
    for (const ok of ['', 'claude-opus-5-5', 'sonnet', 'opus[1m]', 'gpt-x.1']) expect(validModel(ok)).toBe(true)
    for (const bad of ['--dangerous', 'a b', 'x;rm', 42, null, 'a'.repeat(90)]) expect(validModel(bad)).toBe(false)
  })

  it('names models in words', () => {
    expect(modelLabel('api', '')).toBe('Opus 5.5')
    expect(modelLabel('api', 'claude-sonnet-5-5')).toBe('Sonnet 5.5')
    expect(modelLabel('claude', 'opus')).toBe('Opus')
    expect(modelLabel('codex', 'some-model')).toBe('some-model')
    expect(modelLabel('codex', 'gpt-6.2-sol')).toBe('GPT-6.2 Sol')
  })

  it('lists each tool’s models once, with names every tool takes', () => {
    for (const b of ['api', 'claude', 'codex'] as const) {
      const ids = MODEL_OPTIONS[b].map((o) => o.id)
      expect(new Set(ids).size).toBe(ids.length)
      expect(ids.every(validModel)).toBe(true)
    }
    expect(MODEL_OPTIONS.api.map((o) => o.id)).toContain('claude-opus-4-8')
    expect(MODEL_OPTIONS.claude.map((o) => o.id)).toEqual(expect.arrayContaining(['', 'opus', 'fable', 'claude-sonnet-5-5']))
    expect(MODEL_OPTIONS.codex.map((o) => o.id)).toEqual(expect.arrayContaining(['', 'gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna']))
    expect(MODEL_OPTIONS.claude[0].label).toBe('Default')
    expect(MODEL_OPTIONS.codex[0].label).toBe('Default')
  })
})
