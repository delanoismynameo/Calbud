import { describe, expect, it } from 'vitest'
import {
  emptyPigState,
  holdPig,
  isDieValue,
  isPigState,
  other,
  DEFAULT_PIG_OPTIONS,
  rollDie,
  rollPig,
  type PigState,
} from './pigRules'

describe('pig state helpers', () => {
  it('starts at zero with player one to move', () => {
    expect(emptyPigState()).toEqual({ scores: [0, 0], turnTotal: 0, turn: 0 })
    expect(other(0)).toBe(1)
    expect(other(1)).toBe(0)
    expect(DEFAULT_PIG_OPTIONS).toEqual({ mode: 'classic', target: 100 })
  })

  it('isDieValue accepts only whole die faces', () => {
    for (const v of [1, 2, 3, 4, 5, 6]) expect(isDieValue(v)).toBe(true)
    expect(isDieValue(0)).toBe(false)
    expect(isDieValue(7)).toBe(false)
    expect(isDieValue(2.5)).toBe(false)
    expect(isDieValue('4')).toBe(false)
    expect(isDieValue(null)).toBe(false)
  })

  it('rollDie maps the random source onto 1..6', () => {
    expect(rollDie(() => 0)).toBe(1)
    expect(rollDie(() => 0.5)).toBe(4) // floor(3) + 1
    expect(rollDie(() => 0.999)).toBe(6)
    // A stub that returns exactly 1 still lands on a real face.
    expect(rollDie(() => 1)).toBe(6)
  })

  it('isPigState rejects malformed states and accepts real ones', () => {
    expect(isPigState(emptyPigState())).toBe(true)
    expect(isPigState(null)).toBe(false)
    expect(isPigState({ scores: [0, 0], turnTotal: 0, turn: 2 })).toBe(false)
    expect(isPigState({ scores: [0], turnTotal: 0, turn: 0 })).toBe(false)
    expect(isPigState({ scores: [0, -1], turnTotal: 0, turn: 0 })).toBe(false)
    expect(isPigState({ scores: [0, 1.5], turnTotal: 0, turn: 0 })).toBe(false)
    expect(isPigState({ scores: [0, 0], turnTotal: -1, turn: 0 })).toBe(false)
    expect(isPigState({ scores: [0, 0], turnTotal: '3', turn: 0 })).toBe(false)
  })
})

describe('rollPig', () => {
  it('adds the value to the turn total and keeps the turn', () => {
    const state: PigState = { scores: [10, 20], turnTotal: 5, turn: 0 }
    const result = rollPig(state, [4])
    expect(result).not.toBeNull()
    expect(result!.state).toEqual({ scores: [10, 20], turnTotal: 9, turn: 0 })
    expect(result!.winner).toBeNull()
    expect(result!.busted).toBe(false)
  })

  it('a 1 busts the turn: the total is lost and the turn passes', () => {
    const state: PigState = { scores: [10, 20], turnTotal: 17, turn: 0 }
    const result = rollPig(state, [1])!
    expect(result.state).toEqual({ scores: [10, 20], turnTotal: 0, turn: 1 })
    expect(result.winner).toBeNull()
    expect(result.busted).toBe(true)
  })

  it('bust never loses banked points', () => {
    const state: PigState = { scores: [42, 7], turnTotal: 3, turn: 1 }
    const result = rollPig(state, [1])!
    expect(result.state.scores).toEqual([42, 7])
    expect(result.state.turn).toBe(0)
  })

  it('reaching the target with banked points plus the roll wins at once', () => {
    const state: PigState = { scores: [92, 40], turnTotal: 4, turn: 0 }
    const result = rollPig(state, [4])! // 92 + 4 + 4 = 100
    expect(result.winner).toBe(0)
    expect(result.state.turnTotal).toBe(8)
  })

  it('one point short of the target does not win yet', () => {
    const state: PigState = { scores: [95, 0], turnTotal: 0, turn: 1 }
    const result = rollPig(state, [4])! // 95 + 4 = 99
    expect(result.winner).toBeNull()
    expect(result.state.turnTotal).toBe(4)
    const next = rollPig(result.state, [1])! // bust: back to square one
    expect(next.state.turnTotal).toBe(0)
    expect(next.state.turn).toBe(0)
  })

  it('rejects a value that is not a die face', () => {
    expect(rollPig(emptyPigState(), [0])).toBeNull()
    expect(rollPig(emptyPigState(), [7])).toBeNull()
    expect(rollPig(emptyPigState(), [2.5])).toBeNull()
  })

  it('never mutates the input state', () => {
    const state: PigState = { scores: [10, 20], turnTotal: 5, turn: 0 }
    rollPig(state, [4])
    expect(state).toEqual({ scores: [10, 20], turnTotal: 5, turn: 0 })
  })
})

describe('holdPig', () => {
  it('banks the turn total and passes the turn', () => {
    const state: PigState = { scores: [10, 20], turnTotal: 12, turn: 0 }
    const result = holdPig(state)
    expect(result.state).toEqual({ scores: [22, 20], turnTotal: 0, turn: 1 })
    expect(result.winner).toBeNull()
    expect(result.banked).toBe(12)
  })

  it('banking across the target wins', () => {
    const state: PigState = { scores: [90, 92], turnTotal: 10, turn: 1 }
    const result = holdPig(state)
    expect(result.winner).toBe(1)
    expect(result.state.scores).toEqual([90, 102])
    expect(result.state.turnTotal).toBe(0)
  })

  it('holding with zero banked is legal and just passes the turn', () => {
    const result = holdPig({ scores: [3, 8], turnTotal: 0, turn: 0 })
    expect(result.state).toEqual({ scores: [3, 8], turnTotal: 0, turn: 1 })
    expect(result.winner).toBeNull()
    expect(result.banked).toBe(0)
  })

  it('never mutates the input state', () => {
    const state: PigState = { scores: [10, 20], turnTotal: 12, turn: 0 }
    holdPig(state)
    expect(state).toEqual({ scores: [10, 20], turnTotal: 12, turn: 0 })
  })
})

describe('pig modes', () => {
  const state = (scores: [number, number], turnTotal: number): PigState => ({ scores, turnTotal, turn: 0 })

  it('Two Dice: adds both dice, a 1 loses the turn, double 1s wipe the score', () => {
    const options = { mode: 'two-dice', target: 100 } as const
    expect(rollPig(state([30, 5], 10), [4, 4], options)).toMatchObject({ state: { scores: [30, 5], turnTotal: 18, turn: 0 }, gained: 8, busted: false })
    expect(rollPig(state([30, 5], 10), [1, 6], options)).toMatchObject({ state: { scores: [30, 5], turnTotal: 0, turn: 1 }, busted: true, wiped: false })
    expect(rollPig(state([30, 5], 10), [1, 1], options)).toMatchObject({ state: { scores: [0, 5], turnTotal: 0, turn: 1 }, busted: true, wiped: true })
    expect(rollPig(state([0, 0], 0), [4], options)).toBeNull()
  })

  it('Big Pig: doubles count twice, double 1s are 25, a single 1 loses the turn', () => {
    const options = { mode: 'big', target: 100 } as const
    expect(rollPig(state([0, 0], 5), [6, 6], options)).toMatchObject({ gained: 24, state: { turnTotal: 29, turn: 0 } })
    expect(rollPig(state([0, 0], 5), [1, 1], options)).toMatchObject({ gained: 25, busted: false, state: { turnTotal: 30, turn: 0 } })
    expect(rollPig(state([9, 0], 5), [3, 1], options)).toMatchObject({ busted: true, state: { scores: [9, 0], turnTotal: 0, turn: 1 } })
  })

  it('Hog: one throw banks itself and passes the turn, any 1 scores nothing', () => {
    const options = { mode: 'hog', target: 50 } as const
    expect(rollPig(state([10, 0], 0), [2, 3, 6], options)).toMatchObject({ winner: null, state: { scores: [21, 0], turnTotal: 0, turn: 1 } })
    expect(rollPig(state([10, 0], 0), [6, 1, 6], options)).toMatchObject({ busted: true, state: { scores: [10, 0], turn: 1 } })
    expect(rollPig(state([40, 0], 0), [5, 5], options)).toMatchObject({ winner: 0, state: { scores: [50, 0] } })
    expect(rollPig(state([0, 0], 0), [], options)).toBeNull()
    expect(rollPig(state([0, 0], 0), Array<number>(9).fill(2), options)).toBeNull()
  })

  it('Safe Pig: a 1 ends the turn but keeps half of it, rounded down', () => {
    const options = { mode: 'safe', target: 100 } as const
    expect(rollPig(state([10, 0], 15), [1], options)).toMatchObject({ busted: true, kept: 7, state: { scores: [17, 0], turnTotal: 0, turn: 1 } })
  })

  it('wins at the picked target, by roll or by hold', () => {
    expect(rollPig(state([40, 0], 6), [4], { mode: 'classic', target: 50 })!.winner).toBe(0)
    expect(rollPig(state([90, 0], 6), [4], { mode: 'classic', target: 200 })!.winner).toBeNull()
    expect(holdPig(state([40, 0], 10), { mode: 'classic', target: 50 }).winner).toBe(0)
  })
})
