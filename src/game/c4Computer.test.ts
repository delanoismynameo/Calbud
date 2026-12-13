import { describe, expect, it } from 'vitest'
import { COLS, emptyBoard, ROWS, type Board, type Player } from './connect4'
import { computerColumn, playableColumns } from './c4Computer'

// A board helper: set single cells by (row, col), row 0 is the top.
function boardWith(...cells: (readonly [number, number, Player])[]): Board {
  const board: Board = Array(ROWS * COLS).fill(null)
  for (const [row, col, player] of cells) {
    board[row * COLS + col] = player
  }
  return board
}

describe('playableColumns', () => {
  it('lists free columns closest to the middle first', () => {
    // Column 3 is completely full, so it drops out; the rest stay, closest
    // to the middle first, ties keeping column order.
    const board = boardWith(...Array.from({ length: ROWS }, (_, r) => [r, 3, 0] as const))
    expect(playableColumns(board)).toEqual([2, 4, 1, 5, 0, 6])
  })
})

describe('computerColumn', () => {
  it('takes the win when it can', () => {
    // Computer (1) has three across the bottom: columns 0-2, win at 3.
    const board = boardWith([5, 0, 1], [5, 1, 1], [5, 2, 1])
    expect(computerColumn(board, 1)).toBe(3)
  })

  it('blocks the human win when it has no win of its own', () => {
    // Human (0) threatens column 3; the computer has no win of its own.
    const board = boardWith([5, 0, 0], [5, 1, 0], [5, 2, 0], [3, 5, 1])
    expect(computerColumn(board, 1)).toBe(3)
  })

  it('prefers its own win over blocking', () => {
    // Computer wins at column 3; the human separately threatens column 6.
    const board = boardWith(
      [5, 0, 1], [5, 1, 1], [5, 2, 1],
      [2, 6, 0], [3, 6, 0], [4, 6, 0],
    )
    expect(computerColumn(board, 1)).toBe(3)
  })

  it('returns null when the board is full', () => {
    let n = 0
    const board: Board = Array.from({ length: ROWS * COLS }, () => {
      const player = (n % 2) as 0 | 1
      n += 1
      return player
    })
    expect(computerColumn(board, 1)).toBeNull()
  })

  it('plays near the middle on an empty board', () => {
    // Column 3 is dead center; the pick stays within one column of it.
    const board = Array(ROWS * COLS).fill(null) as Board
    for (let i = 0; i < 20; i++) {
      const col = computerColumn(board, 1)
      if (col === null) expect.fail('computer found no column')
      expect(Math.abs(col - 3)).toBeLessThanOrEqual(1)
    }
  })
})

describe('computerColumn (savy)', () => {
  it('still takes the win and still blocks', () => {
    // Computer (1) has three across the bottom: columns 0-2, win at 3.
    const win = boardWith([5, 0, 1], [5, 1, 1], [5, 2, 1])
    expect(computerColumn(win, 1, 'savy')).toBe(3)
    // Human (0) threatens column 3; the computer has no win of its own.
    const block = boardWith([5, 0, 0], [5, 1, 0], [5, 2, 0], [3, 5, 1])
    expect(computerColumn(block, 1, 'savy')).toBe(3)
  })

  it('grows its own line instead of playing the neutral middle', () => {
    // Computer has two across the bottom (columns 0-1). Chill would drift to
    // the middle; savy extends to column 2, making a three-in-a-row threat.
    const board = boardWith([5, 0, 1], [5, 1, 1])
    expect(computerColumn(board, 1, 'savy')).toBe(2)
  })

  it('plays near the middle on an empty board, like chill', () => {
    const board = Array(ROWS * COLS).fill(null) as Board
    for (let i = 0; i < 20; i++) {
      const col = computerColumn(board, 1, 'savy')
      if (col === null) expect.fail('computer found no column')
      expect(Math.abs(col - 3)).toBeLessThanOrEqual(1)
    }
  })
})

describe('computer play on the super board (10 x 8)', () => {
  it('lists all 10 free columns closest to the middle first', () => {
    const cols = playableColumns(emptyBoard('super'))
    expect(cols).toHaveLength(10)
    // The middle of a 10-column board falls between columns 4 and 5.
    expect(new Set([cols[0], cols[1]])).toEqual(new Set([4, 5]))
  })

  it('drops a completely full column', () => {
    const board = emptyBoard('super')
    for (let r = 0; r < 8; r++) board[r * 10 + 0] = r % 2 === 0 ? 0 : 1
    const cols = playableColumns(board)
    expect(cols).toHaveLength(9)
    expect(cols).not.toContain(0)
  })

  it('takes the win on the super board', () => {
    // Computer (1) has three across the bottom: columns 0-2, win at 3.
    const board = emptyBoard('super')
    board[7 * 10 + 0] = 1
    board[7 * 10 + 1] = 1
    board[7 * 10 + 2] = 1
    expect(computerColumn(board, 1, 'chill')).toBe(3)
  })

  it('blocks the human win on the super board', () => {
    // Human (0) threatens column 3; the computer has no win of its own.
    const board = emptyBoard('super')
    board[7 * 10 + 0] = 0
    board[7 * 10 + 1] = 0
    board[7 * 10 + 2] = 0
    expect(computerColumn(board, 1, 'chill')).toBe(3)
  })

  it('plays near the middle of the 10 columns on an empty board', () => {
    const board = emptyBoard('super')
    for (let i = 0; i < 20; i++) {
      const col = computerColumn(board, 1, 'chill')
      if (col === null) expect.fail('computer found no column')
      expect(col).toBeGreaterThanOrEqual(0)
      expect(col).toBeLessThanOrEqual(9)
      expect(Math.abs(col - 4.5)).toBeLessThanOrEqual(1.5)
    }
  })

  it('savy finds a column on the super board too', () => {
    const col = computerColumn(emptyBoard('super'), 1, 'savy')
    expect(col).not.toBeNull()
    expect(col!).toBeGreaterThanOrEqual(0)
    expect(col!).toBeLessThanOrEqual(9)
  })
})

describe('computerColumn with a custom win length', () => {
  it('takes the win at three in a row', () => {
    // Computer (1) has two across the bottom: columns 0-1, win at 2.
    const board = boardWith([5, 0, 1], [5, 1, 1])
    expect(computerColumn(board, 1, 'chill', 3)).toBe(2)
  })

  it('blocks the human win at three in a row', () => {
    // Human (0) has two across the bottom and threatens column 2.
    const board = boardWith([5, 0, 0], [5, 1, 0], [3, 5, 1])
    expect(computerColumn(board, 1, 'chill', 3)).toBe(2)
  })

  it('takes the win at five in a row', () => {
    // Computer (1) has four across the bottom: columns 0-3, win at 4.
    const board = boardWith([5, 0, 1], [5, 1, 1], [5, 2, 1], [5, 3, 1])
    expect(computerColumn(board, 1, 'chill', 5)).toBe(4)
  })

})