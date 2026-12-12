/** Which model each way of drawing uses. Shared by the helper and Settings. */
export type ModelBackend = 'api' | 'claude' | 'codex'
export type ModelPicks = Partial<Record<ModelBackend, string>>
export type ModelOption = { id: string; label: string; note: string }

/** The API's default; Claude Code and Codex use their own unless one is picked. */
export const DEFAULT_API_MODEL = 'claude-opus-5-5'

export const MODEL_OPTIONS: Record<ModelBackend, ModelOption[]> = {
  api: [
    { id: 'claude-opus-5-5', label: 'Opus 5.5', note: 'Best drawings for the price. The default.' },
    { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', note: 'Faster, about half the price. Good for big batches.' },
    { id: 'claude-haiku-5-5', label: 'Haiku 5.5', note: 'Fastest and cheapest. Simpler drawings.' },
    { id: 'claude-fable-5-2', label: 'Fable 5.2', note: 'Most capable, about twice the price of Opus.' },
  ],
  claude: [
    { id: '', label: "Claude Code's default", note: 'Whatever Claude Code is set to (/model in Claude Code).' },
    { id: 'opus', label: 'Opus', note: 'Best drawings. Uses your plan faster.' },
    { id: 'sonnet', label: 'Sonnet', note: 'Faster, and lighter on your limits.' },
    { id: 'haiku', label: 'Haiku', note: 'Fastest. Simpler drawings.' },
  ],
  codex: [{ id: '', label: "Codex's default", note: 'Whatever Codex is set to (model in ~/.codex/config.toml).' }],
}

/** The server/.env line that sets each, and wins over the pick in Settings. */
export const MODEL_ENV: Record<ModelBackend, string> = { api: 'ICON_AGENT_MODEL', claude: 'ICON_AGENT_CLAUDE_MODEL', codex: 'ICON_AGENT_CODEX_MODEL' }

/** A model name as the tools take it, like claude-opus-5-5, sonnet or opus[1m]. '' means the default. */
export const validModel = (s: unknown): s is string => typeof s === 'string' && (s === '' || /^[A-Za-z0-9][A-Za-z0-9._:/@[\]-]{0,79}$/.test(s))

/**
 * The model each backend uses: server/.env first, then the saved pick. '' is that tool's own default.
 * ICON_AGENT_MODEL used to set Claude Code too, so it still does when nothing else says otherwise.
 */
export function effectiveModels(env: Record<string, string | undefined>, saved: ModelPicks) {
  const models = {} as Record<ModelBackend, string>
  const modelFixed = {} as Record<ModelBackend, boolean>
  for (const b of ['api', 'claude', 'codex'] as const) {
    const fromEnv = env[MODEL_ENV[b]]
    modelFixed[b] = !!fromEnv
    const pick = validModel(saved[b]) ? saved[b] : undefined
    models[b] = fromEnv || (pick ?? (b === 'claude' ? env.ICON_AGENT_MODEL || '' : ''))
  }
  return { models, modelFixed }
}

/** How a model reads in Settings: its label if it's one we list, else the name itself. */
export function modelLabel(b: ModelBackend, id: string): string {
  if (b === 'api' && !id) id = DEFAULT_API_MODEL
  return MODEL_OPTIONS[b].find((o) => o.id === id)?.label ?? id
}
