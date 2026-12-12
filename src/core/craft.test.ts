import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { balanceCheck, craftChecks, joinCheck, keylineCheck, overshootCheck } from './craft'
import type { Shape } from './model'
import { svgToShapes } from './svgImport'

const svg = (body: string) => svgToShapes(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${body}</svg>`, 24)

describe('keylines', () => {
  it('asks for a lone circle to be 20 across at 24, and leaves a right-sized one', () => {
    expect(keylineCheck(svg('<circle cx="12" cy="12" r="8"/>'), 24)?.message).toMatch(/20 × 20/)
    expect(keylineCheck(svg('<circle cx="12" cy="12" r="10"/>'), 24)).toBeNull()
  })
  it('leaves a shape alone when it is only part of the icon', () => {
    // A house: the body is a rectangle, but the roof makes the icon taller than it.
    expect(keylineCheck(svg('<rect x="5" y="11" width="14" height="10"/><path d="M3 12 L12 3 L21 12"/>'), 24)).toBeNull()
  })
})

describe('overshoot', () => {
  it('flags a round edge sitting exactly on a flat edge’s line', () => {
    const flush = svg('<rect x="2" y="8" width="8" height="12"/><circle cx="16" cy="14" r="6"/>')
    expect(overshootCheck(flush, 24)?.message).toMatch(/round edge/)
    const over = svg('<rect x="2" y="8" width="8" height="12"/><circle cx="16" cy="14" r="6.5"/>')
    expect(overshootCheck(over, 24)).toBeNull()
  })
})

describe('smooth joins', () => {
  const curve = (bend: number): Shape[] => {
    const a = (bend * Math.PI) / 180
    return [
      {
        id: 'c',
        fill: false,
        stroke: true,
        contours: [
          {
            closed: false,
            nodes: [
              { x: 4, y: 12, r: 0 },
              { x: 12, y: 12, r: 0, in: { x: 9, y: 12 }, out: { x: 12 + 3 * Math.cos(a), y: 12 - 3 * Math.sin(a) } },
              { x: 20, y: 8, r: 0 },
            ],
          },
        ],
      },
    ]
  }
  it('flags a slight kink where handles should line up, not a straight flow or a real corner', () => {
    expect(joinCheck(curve(12))?.ids).toEqual(['c'])
    expect(joinCheck(curve(0))).toBeNull()
    expect(joinCheck(curve(60))).toBeNull()
  })
})

describe('balance', () => {
  it('flags ink that leans to one side', () => {
    expect(balanceCheck(svg('<rect x="2" y="4" width="8" height="16"/>'), 24, 2)?.message).toMatch(/left/)
    expect(balanceCheck(svg('<rect x="6" y="4" width="12" height="16"/>'), 24, 2)).toBeNull()
  })
  it('reads his challenge icon as leaning, since the figure pushes a boulder off to one side', () => {
    const challenge = svgToShapes(readFileSync('src/core/fixtures/challenge-24.svg', 'utf8'), 24)
    expect(craftChecks(challenge, 24, 0).map((f) => f.message).join(' ')).toMatch(/leans/)
  })
  it('lets his lunch icon through', () => {
    const lunch = svgToShapes(readFileSync('src/core/fixtures/lunch-16.svg', 'utf8'), 16)
    expect(balanceCheck(lunch, 16, 0)).toBeNull()
  })
})
