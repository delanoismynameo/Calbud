import { describe, expect, it } from 'vitest'
import { computerTicTacToeMove } from './ticTacToeComputer'
import { legalMoves, startingBoard, type TicTacToeBoard } from './ticTacToeRules'

const boardWith = (one: number[], two: number[]): TicTacToeBoard => {
  const board = startingBoard()
  for (const cell of one) board[cell] = 1
  for (const cell of two) board[cell] = 2
  return board
}

describe('computerTicTacToeMove', () => {
  it('returns null when the board is full', () => {
    const board = boardWith([0, 2, 3, 7, 8], [1, 4, 5, 6])
    expect(computerTicTacToeMove(board, 0, 'chill')).toBeNull()
    expect(computerTicTacToeMove(board, 1, 'savy')).toBeNull()
  })

  it('chill takes an immediate win', () => {
    const board = boardWith([0, 1, 3], [4, 5])
    expect(computerTicTacToeMove(board, 0, 'chill', () => 0)).toBe(2)
  })

  it('chill blocks an immediate loss when it cannot win', () => {
    const board = boardWith([0, 1], [3])
    expect(computerTicTacToeMove(board, 1, 'chill', () => 0)).toBe(2)
  })

  it('chill uses the random source for an ordinary move', () => {
    expect(computerTicTacToeMove(startingBoard(), 0, 'chill', () => 0.99)).toBe(8)
    expect(legalMoves(startingBoard())).toContain(computerTicTacToeMove(startingBoard(), 0, 'chill', () => 0))
  })

  it('savy takes a win and blocks a forced loss', () => {
    const winning = boardWith([0, 1, 3], [4, 5])
    expect(computerTicTacToeMove(winning, 0, 'savy', () => 0)).toBe(2)
    const blocking = boardWith([0, 1], [3])
    expect(computerTicTacToeMove(blocking, 1, 'savy', () => 0)).toBe(2)
  })

  it('savy always returns a legal opening move', () => {
    for (let i = 0; i < 9; i++) {
      const cell = computerTicTacToeMove(startingBoard(), 0, 'savy', () => i / 9)
      expect(legalMoves(startingBoard())).toContain(cell)
    }
  })
})