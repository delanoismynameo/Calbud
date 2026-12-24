import { describe, expect, it } from 'vitest'
import {
  applyReversiMove,
  cellToCoord,
  flipsForMove,
  isReversiBoard,
  isReversiLastMove,
  legalMoves,
  other,
  reversiGameOver,
  reversiScores,
  reversiWinner,
  startingBoard,
  type ReversiBoard,
  type Player,
} from './reversiRules'

// Builds a board from lists of black (1) and white (2) cells; everything
// else is empty. The pass fixture below was derived by hand and verified by
// these tests, not by eye.
const boardWith = (black: number[], white: number[]): ReversiBoard => {
  const board: ReversiBoard = Array(64).fill(0)
  for (const cell of black) board[cell] = 1
  for (const cell of white) board[cell] = 2
  return board
}

describe('startingBoard', () => {
  it('places the classic opening: black on e4 and d5, white on d4 and e5', () => {
    const board = startingBoard()
    expect(board).toHaveLength(64)
    expect(board.filter((c) => c !== 0)).toHaveLength(4)
    expect(board[3 * 8 + 4]).toBe(1) // e4, black
    expect(board[4 * 8 + 3]).toBe(1) // d5, black
    expect(board[3 * 8 + 3]).toBe(2) // d4, white
    expect(board[4 * 8 + 4]).toBe(2) // e5, white
  })

  it('gives black the four classic opening moves: d3, c4, f5, e6', () => {
    expect(legalMoves(startingBoard(), 0)).toEqual([19, 26, 37, 44])
    // The opening is symmetric, so white has its own four mirrored moves
    // (e3, f4, c5, d6) — but the game starts with turn 0, so black moves
    // first and white never gets to play them before that.
    expect(legalMoves(startingBoard(), 1)).toEqual([20, 29, 34, 43])
  })
})

describe('cellToCoord', () => {
  it('reads board coordinates the way players do', () => {
    expect(cellToCoord(0)).toBe('a1')
    expect(cellToCoord(27)).toBe('d4')
    expect(cellToCoord(63)).toBe('h8')
  })
})

describe('flipsForMove', () => {
  it('flips the discs a legal move traps', () => {
    // d3 (19) down the d-file: white d4 (27), then black d5 (35).
    expect(flipsForMove(startingBoard(), 0, 19)).toEqual([27])
  })

  it('returns nothing for an occupied cell or one with no trap', () => {
    const board = startingBoard()
    expect(flipsForMove(board, 0, 27)).toEqual([]) // occupied
    expect(flipsForMove(board, 0, 0)).toEqual([]) // nothing adjacent to flip
    expect(flipsForMove(board, 1, 19)).toEqual([]) // not white's move yet
  })

  it('flips along the row but never wraps across a row edge', () => {
    // a1 empty, b1 white, c1 black: along the row it flips.
    expect(flipsForMove(boardWith([2], [1]), 0, 0)).toEqual([1])
    // h1 white, a2 black (the next row's first cell): a flat index scan
    // would "wrap" h1 into a2; the row/column walk must not. Playing g1
    // flips nothing.
    expect(flipsForMove(boardWith([8], [7]), 0, 6)).toEqual([])
  })
})

describe('applyReversiMove', () => {
  it('places the disc, flips the trapped line and passes the turn', () => {
    const result = applyReversiMove({ board: startingBoard(), turn: 0 }, 19)
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.flips).toBe(1)
    expect(result.board[19]).toBe(1)
    expect(result.board[27]).toBe(1)
    expect(result.turn).toBe(1)
    expect(result.passed).toBe(false)
    expect(result.finished).toBe(false)
  })

  it('returns null for an illegal move', () => {
    expect(applyReversiMove({ board: startingBoard(), turn: 0 }, 0)).toBeNull()
    expect(applyReversiMove({ board: startingBoard(), turn: 0 }, 27)).toBeNull()
  })

  it('keeps the turn when the opponent has no move (a pass)', () => {
    // White (8, 10, 18) is walled in: every black run reaching her discs
    // ends at the board edge or at another white disc. Black plays 27: the
    // up-left diagonal traps white 18 between 27 and black 9. After the
    // flip, white (8, 10) still has no legal move, while black can play 2:
    // its down-right diagonal traps white 10 between 2 and black 18. So
    // the turn stays with black, marked as a pass for white.
    const board = boardWith(
      [0, 1, 9, 16, 17, 24, 26, 31, 32, 34, 35, 38, 40, 42, 44, 45, 48, 50, 52, 53, 56, 58, 59, 62],
      [8, 10, 18],
    )
    expect(legalMoves(board, 0)).toContain(27)
    const result = applyReversiMove({ board, turn: 0 }, 27)
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.flips).toBe(1)
    expect(result.board[18]).toBe(1)
    expect(result.passed).toBe(true)
    expect(result.turn).toBe(0)
    expect(result.finished).toBe(false)
    // White truly has no move left; black still does.
    expect(legalMoves(result.board, 1)).toEqual([])
    expect(legalMoves(result.board, 0).length).toBeGreaterThan(0)
  })

  it('finishes the game when the board fills up', () => {
    // Everything black except h1 white and h2 empty: black plays h2, flips
    // h1, and the board is full.
    const board: ReversiBoard = Array(64).fill(1)
    board[62] = 2
    board[63] = 0
    const result = applyReversiMove({ board, turn: 0 }, 63)
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.finished).toBe(true)
    // The flipped white disc joins the 63 black ones: the whole board.
    expect(reversiScores(result.board)).toEqual([64, 0])
    expect(reversiWinner(result.board)).toBe(0)
  })

  it('finishes on a stalemate when neither side can move', () => {
    // Two black discs alone: no white disc to trap, so nobody can move.
    const board = boardWith([27, 28], [])
    expect(reversiGameOver(board)).toBe(true)
    expect(reversiScores(board)).toEqual([2, 0])
    expect(reversiWinner(board)).toBe(0)
  })
})

describe('reversiWinner', () => {
  it('calls an exact tie a draw', () => {
    const board: ReversiBoard = Array(64).fill(0)
    for (let i = 0; i < 64; i++) board[i] = i % 2 === 0 ? 1 : 2
    expect(reversiScores(board)).toEqual([32, 32])
    expect(reversiWinner(board)).toBeNull()
  })

  it('gives the win to the side with more discs', () => {
    const board: ReversiBoard = Array(64).fill(0)
    for (let i = 0; i < 33; i++) board[i] = 1
    for (let i = 33; i < 64; i++) board[i] = 2
    expect(reversiWinner(board)).toBe(0)
  })
})

describe('isReversiBoard', () => {
  it('accepts a real board and rejects malformed ones', () => {
    expect(isReversiBoard(startingBoard())).toBe(true)
    expect(isReversiBoard('nope')).toBe(false)
    expect(isReversiBoard(Array(63).fill(0))).toBe(false)
    expect(isReversiBoard([1, 2, 3, ...Array(61).fill(0)])).toBe(false)
  })
})

describe('isReversiLastMove', () => {
  it('validates the shape the shared row carries', () => {
    expect(isReversiLastMove({ player: 0, cell: 19, flips: 1, passed: false })).toBe(true)
    expect(isReversiLastMove(null)).toBe(false)
    expect(isReversiLastMove({ player: 2, cell: 19, flips: 1, passed: false })).toBe(false)
    expect(isReversiLastMove({ player: 0, cell: 100, flips: 1, passed: false })).toBe(false)
    expect(isReversiLastMove({ player: 0, cell: 19, flips: 'x', passed: false })).toBe(false)
  })
})

describe('other', () => {
  it('swaps the players', () => {
    expect(other(0 as Player)).toBe(1)
    expect(other(1)).toBe(0)
  })
})
