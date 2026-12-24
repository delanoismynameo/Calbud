import { describe, expect, it } from 'vitest'
import {
  applyGomokuMove,
  cellToCoord,
  emptyGomokuBoard,
  gomokuScores,
  isGomokuBoard,
  isGomokuLastMove,
  legalMoves,
  other,
  winningLine,
  type GomokuBoard,
  type GomokuCell,
  type Player,
} from './gomokuRules'

const C = 10

// Builds a board from lists of black (1) and white (2) cells; the rest is
// empty. A tiny helper keeps the fixtures readable.
const boardWith = (black: number[], white: number[]): GomokuBoard => {
  const board: GomokuBoard = Array(100).fill(0)
  for (const cell of black) board[cell] = 1
  for (const cell of white) board[cell] = 2
  return board
}

describe('emptyGomokuBoard', () => {
  it('is 100 empty cells with player 0 to move', () => {
    const board = emptyGomokuBoard()
    expect(board).toHaveLength(100)
    expect(board.every((c) => c === 0)).toBe(true)
  })
})

describe('cellToCoord', () => {
  it('reads board coordinates the way players do', () => {
    expect(cellToCoord(0)).toBe('a1')
    expect(cellToCoord(9)).toBe('j1')
    expect(cellToCoord(50)).toBe('a6')
    expect(cellToCoord(99)).toBe('j10')
  })
})

describe('legalMoves', () => {
  it('lists only empty cells', () => {
    const board = boardWith([1, 2, 3], [])
    const moves = legalMoves(board)
    expect(moves).toContain(0)
    expect(moves).not.toContain(1)
    expect(moves).not.toContain(2)
    expect(moves).not.toContain(3)
  })

  it('is empty on a full board', () => {
    expect(legalMoves(Array(100).fill(1))).toEqual([])
  })
})

describe('winningLine', () => {
  it('returns the five stones of the just-played winning line', () => {
    const board = boardWith([0, 1, 2, 3], [])
    const withWin = board.slice() as GomokuCell[]
    withWin[4] = 1
    expect(winningLine(withWin, 4)).toEqual([0, 1, 2, 3, 4])
  })

  it('returns nothing when the cell is empty or not in a line', () => {
    expect(winningLine(boardWith([0, 1, 2], []), 0)).toEqual([])
    expect(winningLine(boardWith([0], []), 0)).toEqual([])
  })
})

describe('applyGomokuMove', () => {
  it('places a stone, passes the turn and does not finish', () => {
    const result = applyGomokuMove({ board: emptyGomokuBoard(), turn: 0 }, 0)
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.board[0]).toBe(1)
    expect(result.turn).toBe(1)
    expect(result.finished).toBe(false)
    expect(result.winner).toBeNull()
  })

  it('wins immediately on a horizontal five', () => {
    const base = boardWith([10, 11, 12, 13], [])
    const result = applyGomokuMove({ board: base, turn: 0 }, 14)
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.board[14]).toBe(1)
    expect(result.finished).toBe(true)
    expect(result.winner).toBe(0)
  })

  it('returns null for an occupied cell', () => {
    const base = boardWith([5], [])
    expect(applyGomokuMove({ board: base, turn: 0 }, 5)).toBeNull()
  })

  it('is a draw when the board fills up without a line', () => {
    // Pairs of columns that swap every row, so no line gets past two.
    const board: GomokuBoard = Array.from({ length: 100 }, (_, cell) =>
      (Math.floor((cell % 10) / 2) + Math.floor(cell / 10)) % 2 === 0 ? 1 : 2)
    board[0] = 0
    expect(applyGomokuMove({ board, turn: 0 }, 0)).toMatchObject({ finished: true, winner: null })
  })

  it('follows the chosen win length and board size', () => {
    const four = boardWith([0, 1, 2], [])
    expect(applyGomokuMove({ board: four, turn: 0 }, 3, 4)).toMatchObject({ finished: true, winner: 0 })
    expect(applyGomokuMove({ board: four, turn: 0 }, 3, 5)).toMatchObject({ finished: false })
    const five = boardWith([0, 1, 2, 3], [])
    expect(applyGomokuMove({ board: five, turn: 0 }, 4, 6)).toMatchObject({ finished: false })
    // On 13 x 13, the end of one row and the start of the next never join up.
    const wide = emptyGomokuBoard(13)
    for (const cell of [10, 11, 12, 13]) wide[cell] = 1
    expect(applyGomokuMove({ board: wide, turn: 0 }, 14)).toMatchObject({ finished: false })
    expect(cellToCoord(168, 13)).toBe('m13')
  })
})

describe('gomokuScores', () => {
  it('counts stones per player index', () => {
    expect(gomokuScores(boardWith([0, 1, 2], [3, 4]))).toEqual([3, 2])
  })
})

describe('winning as the side that moved second', () => {
  it('is a win, not a draw, although both sides have five stones', () => {
    const board = boardWith([20, 23, 26, 41, 44], [0, 1, 2, 3])
    const result = applyGomokuMove({ board, turn: 1 }, 4)
    expect(result && gomokuScores(result.board)).toEqual([5, 5])
    expect(result).toMatchObject({ finished: true, winner: 1 })
  })
})

describe('isGomokuBoard', () => {
  it('accepts a real board and rejects malformed ones', () => {
    expect(isGomokuBoard(emptyGomokuBoard())).toBe(true)
    expect(isGomokuBoard('nope')).toBe(false)
    expect(isGomokuBoard(Array(99).fill(0))).toBe(false)
    expect(isGomokuBoard([1, 2, 3, ...Array(97).fill(0)])).toBe(false)
  })
})

describe('isGomokuLastMove', () => {
  it('validates the shape the shared row carries', () => {
    expect(isGomokuLastMove({ player: 0, cell: 5 })).toBe(true)
    expect(isGomokuLastMove(null)).toBe(false)
    expect(isGomokuLastMove({ player: 2, cell: 5 })).toBe(false)
    expect(isGomokuLastMove({ player: 0, cell: 169 })).toBe(false)
    expect(isGomokuLastMove({ player: 0, cell: 'x' })).toBe(false)
  })
})

describe('other', () => {
  it('swaps the players', () => {
    expect(other(0 as Player)).toBe(1)
    expect(other(1)).toBe(0)
  })
})
