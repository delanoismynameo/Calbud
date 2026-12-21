import { describe, expect, it } from 'vitest'
import { computerPigDecision } from './pigComputer'
import type { PigState } from './pigRules'

const state = (scores: [number, number], turnTotal: number, turn: 0 | 1 = 0): PigState => ({
  scores,
  turnTotal,
  turn,
})

describe('computerPigDecision — chill', () => {
  it('rolls from the start of a turn', () => {
    expect(computerPigDecision(state([0, 0], 0), 'chill')).toBe('roll')
  })

  it('keeps rolling until the turn total reaches 20, then banks', () => {
    expect(computerPigDecision(state([10, 30], 19), 'chill')).toBe('roll')
    expect(computerPigDecision(state([10, 30], 20), 'chill')).toBe('hold')
    expect(computerPigDecision(state([10, 30], 25), 'chill')).toBe('hold')
  })

  it('does not care about the score gap', () => {
    expect(computerPigDecision(state([5, 90], 15), 'chill')).toBe('roll')
    expect(computerPigDecision(state([90, 5], 15), 'chill')).toBe('roll')
  })
})

describe('computerPigDecision — savy', () => {
  it('rolls from the start of a turn', () => {
    expect(computerPigDecision(state([0, 0], 0), 'savy')).toBe('roll')
  })

  it('rolls while the expected gain beats the bust risk (up to 17), banks at 18', () => {
    expect(computerPigDecision(state([20, 20], 17), 'savy')).toBe('roll')
    expect(computerPigDecision(state([20, 20], 18), 'savy')).toBe('hold')
    expect(computerPigDecision(state([20, 20], 30), 'savy')).toBe('hold')
  })

  it('is braver when behind: chases up to 21, banks at 22', () => {
    expect(computerPigDecision(state([10, 40], 21), 'savy')).toBe('roll')
    expect(computerPigDecision(state([10, 40], 22), 'savy')).toBe('hold')
  })

  it('is safer when well ahead (15+ up): banks at 15', () => {
    expect(computerPigDecision(state([60, 40], 14), 'savy')).toBe('roll')
    expect(computerPigDecision(state([60, 40], 15), 'savy')).toBe('hold')
  })

  it('uses the plain threshold when only slightly ahead', () => {
    expect(computerPigDecision(state([30, 25], 17), 'savy')).toBe('roll')
    expect(computerPigDecision(state([30, 25], 18), 'savy')).toBe('hold')
  })

  it('works the same for either side to move', () => {
    expect(computerPigDecision(state([20, 20], 18, 1), 'savy')).toBe('hold')
    // Player two to move now: player two (10) is behind player one (40).
    expect(computerPigDecision(state([40, 10], 21, 1), 'savy')).toBe('roll')
    expect(computerPigDecision(state([40, 10], 22, 1), 'savy')).toBe('hold')
  })
})