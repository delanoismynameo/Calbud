import { describe, expect, it } from 'vitest'
import {
  applyTicTacToeMove,
  cellToCoord,
  findTicTacToeWinLine,
  isTicTacToeBoard,
  isTicTacToeLastMove,
  isTicTacToeMarks,
  legalMoves,
  startingBoard,
  ticTacToeScores,
  vanishingCell,
  type TicTacToeBoard,
  type TicTacToeState,
} from './ticTacToeRules'

const boardWith = (one: number[], two: number[]): TicTacToeBoard => {
  const board = startingBoard()
  for (const cell of one) board[cell] = 1
  for (const cell of two) board[cell] = 2
  return board
}

describe('Tic Tac Toe rules', () => {
  it('starts with nine empty cells and nine legal moves', () => {
    const board = startingBoard()
    expect(board).toHaveLength(9)
    expect(board.every((cell) => cell === 0)).toBe(true)
    expect(legalMoves(board)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
    expect(cellToCoord(0)).toBe('A1')
    expect(cellToCoord(8)).toBe('C3')
  })

  it('alternates turns and rejects occupied or invalid cells', () => {
    const first = applyTicTacToeMove({ board: startingBoard(), turn: 0 }, 4)
    expect(first).not.toBeNull()
    if (!first) return
    expect(first.board[4]).toBe(1)
    expect(first.turn).toBe(1)
    expect(first.finished).toBe(false)
    expect(applyTicTacToeMove({ board: first.board, turn: 1 }, 4)).toBeNull()
    expect(applyTicTacToeMove({ board: first.board, turn: 1 }, -1)).toBeNull()
    expect(applyTicTacToeMove({ board: first.board, turn: 1 }, 9)).toBeNull()
  })

  it('finds every kind of winning line', () => {
    expect(findTicTacToeWinLine(boardWith([0, 1, 2], [3, 4]), 0)).toEqual([0, 1, 2])
    expect(findTicTacToeWinLine(boardWith([0, 3, 6], [1, 2]), 0)).toEqual([0, 3, 6])
    expect(findTicTacToeWinLine(boardWith([0, 4, 8], [1, 2]), 0)).toEqual([0, 4, 8])
    expect(findTicTacToeWinLine(boardWith([2, 4, 6], [0, 1]), 0)).toEqual([2, 4, 6])
    expect(findTicTacToeWinLine(boardWith([0, 1], [2, 3]), 0)).toBeNull()
  })

  it('finishes as soon as the mover makes a line', () => {
    const board = boardWith([0, 1, 3], [4, 5])
    const result = applyTicTacToeMove({ board, turn: 0 }, 2)
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.finished).toBe(true)
    expect(result.winner).toBe(0)
    expect(result.winLine).toEqual([0, 1, 2])
    expect(result.turn).toBe(0)
  })

  it('finishes a full board without a line as a draw', () => {
    // X O X / X O O / O X _ ; the last X makes a full draw, not a win.
    const board = boardWith([0, 2, 3, 7], [1, 4, 5, 6])
    const result = applyTicTacToeMove({ board, turn: 0 }, 8)
    expect(result).not.toBeNull()
    if (!result) return
    expect(result.finished).toBe(true)
    expect(result.winner).toBeNull()
    expect(result.winLine).toBeNull()
    expect(ticTacToeScores(result.board)).toEqual([5, 4])
  })

  it('validates boards and last-move markers from storage', () => {
    expect(isTicTacToeBoard(startingBoard())).toBe(true)
    expect(isTicTacToeBoard([0, 1, 2])).toBe(false)
    expect(isTicTacToeBoard([0, 1, 2, 3, 4, 5, 6, 7, 8])).toBe(false)
    expect(isTicTacToeLastMove({ player: 0, cell: 8 })).toBe(true)
    expect(isTicTacToeLastMove({ player: 2, cell: 8 })).toBe(false)
    expect(isTicTacToeLastMove({ player: 0, cell: 25 })).toBe(false)
    expect(isTicTacToeLastMove(null)).toBe(false)
  })

  it('needs four in a row on the bigger boards', () => {
    const board = startingBoard(4)
    for (const cell of [0, 1, 2]) board[cell] = 1
    expect(findTicTacToeWinLine(board, 0)).toBeNull()
    expect(applyTicTacToeMove({ board, turn: 0 }, 3)).toMatchObject({ finished: true, winner: 0 })
    expect(cellToCoord(24, 5)).toBe('E5')
  })

  it('takes the oldest mark away in the vanishing game', () => {
    // X on A1, B1, C2 (in that order), O on A2, B2, C3.
    const state: TicTacToeState = { board: boardWith([0, 1, 5], [3, 4, 8]), turn: 0, rules: 'vanishing', marks: [0, 3, 1, 4, 5, 8] }
    expect(vanishingCell(state, 0)).toBe(0)
    expect(vanishingCell({ ...state, rules: 'classic' }, 0)).toBeNull()
    // C1 would finish the top row, but A1 has just left it.
    const result = applyTicTacToeMove(state, 2)
    expect(result).toMatchObject({ finished: false, turn: 1, marks: [3, 1, 4, 5, 8, 2] })
    expect(result?.board).toEqual(boardWith([1, 5, 2], [3, 4, 8]))
    expect(isTicTacToeMarks(state.marks, state.board)).toBe(true)
    expect(isTicTacToeMarks([0, 3, 1], state.board)).toBe(false)
    expect(isTicTacToeMarks(undefined, state.board)).toBe(false)
  })
})
