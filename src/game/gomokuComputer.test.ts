import { describe, expect, it } from 'vitest'
import { computerGomokuMove } from './gomokuComputer'
import { emptyGomokuBoard } from './gomokuRules'
import type { GomokuBoard } from './gomokuRules'

// Builds a board from lists of black (1) and white (2) cells; the rest is
// empty.
const boardWith = (black: number[], white: number[]): GomokuBoard => {
  const board: GomokuBoard = Array(100).fill(0)
  for (const cell of black) board[cell] = 1
  for (const cell of white) board[cell] = 2
  return board
}

describe('computerGomokuMove', () => {
  it('returns null when the player has no legal move', () => {
    const full = boardWith(Array.from({ length: 100 }, (_, i) => i), [])
    expect(computerGomokuMove(full, 0, 'chill')).toBeNull()
    expect(computerGomokuMove(full, 0, 'savy')).toBeNull()
  })

  it('both levels take an immediate winning move', () => {
    // Black has four in a row along the top: 0, 1, 2, 3. Playing 4 completes
    // five and wins. The white stones are out of the way.
    const board = boardWith([0, 1, 2, 3], [12, 13, 14])
    expect(computerGomokuMove(board, 0, 'chill')).toBe(4)
    expect(computerGomokuMove(board, 0, 'savy')).toBe(4)
  })

  it('both levels block a stone that would win for the opponent', () => {
    // White has four in a row along the top: 0, 1, 2, 3. Black must answer 4
    // to stop the win. Neither level lets white complete five.
    const board = boardWith([12, 22], [0, 1, 2, 3])
    expect(computerGomokuMove(board, 0, 'chill')).toBe(4)
    expect(computerGomokuMove(board, 0, 'savy')).toBe(4)
  })

  it('savy plays the centre e5 (cell 44) on a fresh board', () => {
    for (let i = 0; i < 20; i++) {
      const cell = computerGomokuMove(emptyGomokuBoard(), 0, 'savy')
      expect(cell).toBe(44)
    }
  })

  it('chill plays the centre on a fresh board', () => {
    for (let i = 0; i < 20; i++) {
      const cell = computerGomokuMove(emptyGomokuBoard(), 0, 'chill')
      expect(cell).toBe(44)
    }
  })

  it('both levels stop an open three', () => {
    // White has e4-e5-e6 with both ends open: left alone it makes an open four.
    const board = boardWith([0, 9], [34, 44, 54])
    for (let i = 0; i < 20; i++) {
      for (const level of ['chill', 'savy'] as const) {
        expect([14, 24, 64, 74]).toContain(computerGomokuMove(board, 0, level))
      }
    }
  })
})
