import { describe, expect, it } from 'vitest'
import {
  applyDotsMove,
  boxName,
  boxesOfLine,
  describeLine,
  dotsBoardFull,
  dotsScores,
  dotsWinner,
  emptyDotsState,
  horizontalLine,
  isDotsLastMove,
  isDotsState,
  isLineLegal,
  linesOfBox,
  other,
  sidesClaimed,
  verticalLine,
  type DotsState,
  type Player,
} from './dotsRules'

const DOTS_LINES = 60
const DOTS_BOXES = 25

// Builds a state from a list of claimed line indices (everything claimed
// counts as player 1; the AI and the side math never read the owner).
const stateWith = (claimed: number[], turn: Player = 0): DotsState => {
  const state = emptyDotsState()
  for (const line of claimed) state.lines[line] = 1
  state.turn = turn
  return state
}

describe('board geometry', () => {
  it('lays out 60 lines and 25 boxes', () => {
    const state = emptyDotsState()
    expect(state.lines).toHaveLength(DOTS_LINES)
    expect(state.lines.every((v) => v === 0)).toBe(true)
    expect(state.boxes).toHaveLength(DOTS_BOXES)
    expect(state.turn).toBe(0)
  })

  it('gives every square four distinct lines on the board', () => {
    for (let box = 0; box < DOTS_BOXES; box++) {
      const lines = linesOfBox(box)
      expect(lines).toHaveLength(4)
      expect(new Set(lines).size).toBe(4)
      for (const line of lines) {
        expect(line).toBeGreaterThanOrEqual(0)
        expect(line).toBeLessThan(DOTS_LINES)
      }
    }
  })

  it('maps lines back to the squares they touch', () => {
    // The top line of A1 touches only A1; an interior line touches two.
    expect(boxesOfLine(horizontalLine(0, 0))).toEqual([0])
    expect(boxesOfLine(horizontalLine(2, 2))).toEqual([7, 12]) // A1's bottom is B3's top
    expect(boxesOfLine(verticalLine(0, 0))).toEqual([0])
    expect(boxesOfLine(verticalLine(1, 3))).toEqual([7, 8])
    // Every line touches at least one square, and every square is touched
    // by exactly four lines: the two maps are consistent inverses.
    const touches = new Array(DOTS_BOXES).fill(0)
    for (let line = 0; line < DOTS_LINES; line++) {
      const boxes = boxesOfLine(line)
      expect(boxes.length).toBeGreaterThanOrEqual(1)
      expect(boxes.length).toBeLessThanOrEqual(2)
      for (const box of boxes) touches[box]++
    }
    expect(touches.every((n) => n === 4)).toBe(true)
  })

  it('counts the claimed sides of a square', () => {
    const state = stateWith([horizontalLine(0, 0), verticalLine(0, 0)])
    expect(sidesClaimed(state, 0)).toBe(2)
    expect(sidesClaimed(state, 1)).toBe(0)
  })
})

describe('describeLine and boxName', () => {
  it('reads lines the way players do, 1-based', () => {
    expect(describeLine(horizontalLine(0, 0))).toBe('horizontal line, row 1, gap 1')
    expect(describeLine(horizontalLine(5, 4))).toBe('horizontal line, row 6, gap 5')
    expect(describeLine(verticalLine(0, 0))).toBe('vertical line, row 1, gap 1')
    expect(describeLine(verticalLine(4, 5))).toBe('vertical line, row 5, gap 6')
  })

  it('names squares like columns A-E and rows 1-5', () => {
    expect(boxName(0)).toBe('A1')
    expect(boxName(7)).toBe('C2')
    expect(boxName(24)).toBe('E5')
  })
})

describe('applyDotsMove', () => {
  it('claims a line and passes the turn', () => {
    const result = applyDotsMove(emptyDotsState(), horizontalLine(0, 0))
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.state.lines[horizontalLine(0, 0)]).toBe(1)
    expect(result.captured).toBe(false)
    expect(result.turn).toBe(1)
    expect(result.finished).toBe(false)
  })

  it('returns null for a claimed line or an index off the board', () => {
    const state = stateWith([horizontalLine(0, 0)])
    expect(applyDotsMove(state, horizontalLine(0, 0))).toBeNull()
    expect(applyDotsMove(state, -1)).toBeNull()
    expect(applyDotsMove(state, DOTS_LINES)).toBeNull()
    expect(isLineLegal(state, horizontalLine(0, 1))).toBe(true)
  })

  it('takes the square its fourth side completes and keeps the turn', () => {
    // A1 has its top, bottom and left; the right completes it.
    const state = stateWith([horizontalLine(0, 0), horizontalLine(1, 0), verticalLine(0, 0)])
    const result = applyDotsMove(state, verticalLine(0, 1))
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.captured).toBe(true)
    expect(result.turn).toBe(0) // the capture buys another move
    expect(result.state.boxes[0]).toBe(1)
    expect(dotsScores(result.state)).toEqual([1, 0])
    expect(result.finished).toBe(false)
  })

  it('lets the taker keep taking: a chain runs in one turn', () => {
    // A1 misses its right side and B1 misses its left side — the very same
    // line. Claiming it completes BOTH squares in one move, and the turn
    // stays with the mover either way.
    const state = stateWith([
      horizontalLine(0, 0), horizontalLine(1, 0), verticalLine(0, 0), // A1 minus right
      horizontalLine(0, 1), horizontalLine(1, 1), verticalLine(0, 2), // B1 minus left
    ])
    const first = applyDotsMove(state, verticalLine(0, 1)) // A1's right = B1's left
    expect(first).not.toBeNull()
    if (!first) return
    expect(first.captured).toBe(true)
    expect(first.state.boxes[0]).toBe(1)
    expect(first.state.boxes[1]).toBe(1)
    expect(first.turn).toBe(0)
  })

  it('finishes the game when the last square is claimed', () => {
    // Every line is claimed except the one shared by A1 and B1, and those
    // two squares are the only ones without an owner.
    const state: DotsState = {
      lines: Array(DOTS_LINES).fill(1),
      boxes: Array(DOTS_BOXES).fill(1),
      turn: 0,
    }
    state.lines[verticalLine(0, 1)] = 0
    state.boxes[0] = 0
    state.boxes[1] = 0
    const result = applyDotsMove(state, verticalLine(0, 1))
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.captured).toBe(true)
    expect(dotsBoardFull(result.state)).toBe(true)
    expect(result.finished).toBe(true)
  })
})

describe('dotsScores and dotsWinner', () => {
  it('counts the squares per player', () => {
    const state: DotsState = {
      lines: Array(DOTS_LINES).fill(0),
      boxes: Array(DOTS_BOXES).fill(0),
      turn: 0,
    }
    state.boxes[0] = 1
    state.boxes[1] = 1
    state.boxes[2] = 2
    expect(dotsScores(state)).toEqual([2, 1])
  })

  it('gives the win to the side with more squares and calls a tie a draw', () => {
    const state: DotsState = {
      lines: Array(DOTS_LINES).fill(0),
      boxes: Array(DOTS_BOXES).fill(0),
      turn: 0,
    }
    expect(dotsWinner(state)).toBeNull() // 0-0 is a tie
    state.boxes[0] = 1
    expect(dotsWinner(state)).toBe(0)
    for (let i = 1; i < 13; i++) state.boxes[i] = 2
    expect(dotsScores(state)).toEqual([1, 12])
    expect(dotsWinner(state)).toBe(1)
  })
})

describe('isDotsState', () => {
  it('accepts a real state and rejects malformed ones', () => {
    expect(isDotsState(emptyDotsState())).toBe(true)
    expect(isDotsState('nope')).toBe(false)
    expect(isDotsState({ ...emptyDotsState(), lines: Array(DOTS_LINES - 1).fill(0) })).toBe(false)
    expect(isDotsState({ ...emptyDotsState(), boxes: Array(DOTS_BOXES).fill(3) })).toBe(false)
    expect(isDotsState({ ...emptyDotsState(), turn: 2 })).toBe(false)
  })
})

describe('isDotsLastMove', () => {
  it('validates the shape the shared row carries', () => {
    expect(isDotsLastMove({ player: 0, line: 12, captured: false })).toBe(true)
    expect(isDotsLastMove({ player: 1, line: 59, captured: true })).toBe(true)
    expect(isDotsLastMove(null)).toBe(false)
    expect(isDotsLastMove({ player: 2, line: 12, captured: false })).toBe(false)
    expect(isDotsLastMove({ player: 0, line: 112, captured: false })).toBe(false)
    expect(isDotsLastMove({ player: 0, line: 12, captured: 'yes' })).toBe(false)
  })
})

describe('other', () => {
  it('swaps the players', () => {
    expect(other(0 as Player)).toBe(1)
    expect(other(1)).toBe(0)
  })
})
