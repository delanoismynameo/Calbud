import { describe, expect, it } from 'vitest'
import { computerDotsLine } from './dotsComputer'
import {
  emptyDotsState,
  horizontalLine,
  verticalLine,
  DOTS_LINES,
  type DotsState,
} from './dotsRules'

// Builds a state from a list of claimed line indices; the AI only ever
// reads which lines are claimed, never their owner.
const stateWith = (claimed: number[]): DotsState => {
  const state = emptyDotsState()
  for (const line of claimed) state.lines[line] = 1
  return state
}

describe('computerDotsLine', () => {
  it('returns null when the board is full', () => {
    const full = emptyDotsState()
    full.lines = full.lines.map(() => 1)
    expect(computerDotsLine(full)).toBeNull()
    expect(computerDotsLine(full, 'savy')).toBeNull()
  })

  it('takes a square on the table at both levels', () => {
    // A1 has its top, bottom and left: its right completes it.
    const state = stateWith([horizontalLine(0, 0), horizontalLine(1, 0), verticalLine(0, 0)])
    expect(computerDotsLine(state, 'chill')).toBe(verticalLine(0, 1))
    expect(computerDotsLine(state, 'savy')).toBe(verticalLine(0, 1))
  })

  it('savy never opens a square when a safe line exists', () => {
    // A1 has its top and bottom: claiming its left or right would leave it
    // with three sides — an opening. Far-away lines are safe.
    const state = stateWith([horizontalLine(0, 0), horizontalLine(1, 0)])
    const opening = new Set([verticalLine(0, 0), verticalLine(0, 1)])
    for (let i = 0; i < 20; i++) {
      const line = computerDotsLine(state, 'savy')
      expect(line).not.toBeNull()
      if (line === null) continue
      expect(opening.has(line)).toBe(false)
    }
  })

  it('chill also plays safe when it can see a safe line', () => {
    const state = stateWith([horizontalLine(0, 0), horizontalLine(1, 0)])
    const opening = new Set([verticalLine(0, 0), verticalLine(0, 1)])
    for (let i = 0; i < 20; i++) {
      const line = computerDotsLine(state, 'chill')
      expect(line).not.toBeNull()
      if (line === null) continue
      expect(opening.has(line)).toBe(false)
    }
  })

  it('savy gives away the fewest squares when everything opens', () => {
    // Every horizontal line is claimed, so every square has two sides: any
    // vertical line opens. The outer columns open ONE square; the interior
    // columns open two. Savy must stay on the edges.
    const state = emptyDotsState()
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 5; col++) state.lines[horizontalLine(row, col)] = 1
    }
    const edges = new Set<number>()
    for (let row = 0; row < 5; row++) {
      edges.add(verticalLine(row, 0))
      edges.add(verticalLine(row, 5))
    }
    for (let i = 0; i < 20; i++) {
      const line = computerDotsLine(state, 'savy')
      expect(line).not.toBeNull()
      if (line === null) continue
      expect(edges.has(line)).toBe(true)
    }
    // Chill has no safe line here, so it wanders anywhere on the board.
    const chill = computerDotsLine(state, 'chill')
    expect(chill).not.toBeNull()
    if (chill !== null) {
      expect(chill).toBeGreaterThanOrEqual(30)
      expect(chill).toBeLessThan(DOTS_LINES)
    }
  })

  it('only ever returns an unclaimed line', () => {
    const state = stateWith([horizontalLine(0, 0), horizontalLine(0, 1), horizontalLine(0, 2)])
    for (const difficulty of ['chill', 'savy'] as const) {
      for (let i = 0; i < 20; i++) {
        const line = computerDotsLine(state, difficulty)
        expect(line).not.toBeNull()
        if (line === null) continue
        expect(state.lines[line]).toBe(0)
      }
    }
  })
})
