import { describe, expect, it } from 'vitest'
import { missingSceneSpots, SCENES } from './previewScenes'
import { problemsAt } from './previewTheme'
import { newIcon } from './core/model'

describe('preview scenes and problems', () => {
  it('finds every place a scene asks for', () => {
    expect(missingSceneSpots()).toEqual([])
    expect(SCENES.every((s) => s.spots.length > 0)).toBe(true)
  })

  it('flags a size stretched far from its drawing', () => {
    const icon = newIcon('Dot')
    const src = icon.source
    expect(problemsAt(icon, src).some((m) => /stretched/.test(m))).toBe(false)
    expect(problemsAt(icon, src * 2).some((m) => /stretched/.test(m))).toBe(true)
  })
})
