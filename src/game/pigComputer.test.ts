import { describe, expect, it } from 'vitest'
import { computerHogDice, computerPigDecision } from './pigComputer'
import { diceInMode, emptyPigState, holdPig, PIG_MODES, PIG_TARGETS, rollDice, rollPig, type PigOptions, type PigState, type Player } from './pigRules'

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

// Plays Savy against Chill until someone wins; true when Savy did.
function savyWins(options: PigOptions, savy: Player): boolean {
  let game = emptyPigState()
  for (;;) {
    const level = game.turn === savy ? 'savy' : 'chill'
    const count = options.mode === 'hog' ? computerHogDice(game, level, options) : diceInMode(options.mode)
    const result = computerPigDecision(game, level, options) === 'hold' ? holdPig(game, options) : rollPig(game, rollDice(count), options)
    if (!result) throw new Error('stuck')
    if (result.winner !== null) {
      expect(result.state.scores[result.winner] + result.state.turnTotal).toBeGreaterThanOrEqual(options.target)
      return result.winner === savy
    }
    game = result.state
  }
}

describe('the computer in every pig mode', () => {
  it.each(PIG_MODES.flatMap((mode) => PIG_TARGETS.map((target) => ({ mode, target }))))('$mode to $target reaches a proper end', (options) => {
    for (let i = 0; i < 20; i++) savyWins(options, i % 2 === 0 ? 0 : 1)
  })

  it.each(['big', 'hog', 'safe'] as const)('Savy is the stronger one in %s', (mode) => {
    let wins = 0
    for (let i = 0; i < 1000; i++) if (savyWins({ mode, target: 100 }, i % 2 === 0 ? 0 : 1)) wins++
    expect(wins).toBeGreaterThan(510)
  })

  it('Hog: Savy throws few dice when only a few points are missing', () => {
    const options = { mode: 'hog', target: 100 } as const
    expect(computerHogDice(state([98, 0], 0), 'savy', options)).toBeLessThanOrEqual(2)
    expect(computerHogDice(state([0, 0], 0), 'savy', options)).toBeGreaterThanOrEqual(5)
  })
})
