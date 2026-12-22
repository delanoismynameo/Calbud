import { describe, expect, it } from 'vitest'
import { computerReversiMove } from './reversiComputer'
import { startingBoard, type ReversiBoard } from './reversiRules'

// Builds a board from lists of black (1) and white (2) cells; everything
// else is empty.
const boardWith = (black: number[], white: number[]): ReversiBoard => {
  const board: ReversiBoard = Array(64).fill(0)
  for (const cell of black) board[cell] = 1
  for (const cell of white) board[cell] = 2
  return board
}

describe('computerReversiMove', () => {
  it('returns null when the player has no legal move', () => {
    // Two black discs alone: white can never move (no black run can end at
    // a white disc that does not exist).
    const board = boardWith([27, 28], [])
    expect(computerReversiMove(board, 1, 'chill')).toBeNull()
    expect(computerReversiMove(board, 1, 'savy')).toBeNull()
  })

  it('chill plays one of the four opening moves on a fresh board', () => {
    for (let i = 0; i < 20; i++) {
      const cell = computerReversiMove(startingBoard(), 0, 'chill')
      expect([19, 26, 37, 44]).toContain(cell)
    }
  })

  it('chill takes the biggest flip when it is unique', () => {
    // Corner a1 flips six discs (b1-g1 white, h1 black); so does 9 up the
    // b-file, but the corner wins the flip tie. Every other move flips less.
    const white = [1, 2, 3, 4, 5, 6]
    const board = boardWith([7], white)
    expect(computerReversiMove(board, 0, 'chill')).toBe(0)
  })

  it('chill favours a corner when the flips tie', () => {
    // Two moves each flip exactly one disc: the corner a1 (white b1, black
    // c1) and d1 (white d2, black d3). The corner wins the tie.
    const board = boardWith([2, 19], [1, 11])
    expect(computerReversiMove(board, 0, 'chill')).toBe(0)
  })

  it('savy takes the corner even when it flips fewer discs', () => {
    // Corner a1 flips one (white b1, black c2); cell 12 (e2) flips three
    // down the e-file (e3, e4, e5 white, ending at black e6). Chill takes
    // the three, savy takes the corner.
    const board = boardWith([2, 44], [1, 20, 28, 36])
    expect(computerReversiMove(board, 0, 'chill')).toBe(12)
    expect(computerReversiMove(board, 0, 'savy')).toBe(0)
  })

  it('savy steers away from the X squares when it has a choice', () => {
    // Cell 9 is an X square (diagonally beside corner a1) and flips one;
    // cells 19 and 20 flip one too and are not X squares. Savy never plays
    // the X square; chill may play any of the three.
    const board = boardWith([25, 36], [17, 28])
    for (let i = 0; i < 20; i++) {
      const savy = computerReversiMove(board, 0, 'savy')
      expect(savy).not.toBe(9)
      expect([19, 20]).toContain(savy)
      const chill = computerReversiMove(board, 0, 'chill')
      expect([9, 19, 20]).toContain(chill)
    }
  })
})