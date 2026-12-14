import { describe, expect, it } from 'vitest'
import { applyMove, COLS, defaultColorsOrdered, defaultGameColors, discGradient, dimsFor, emptyBoard, findWinLine, formatClock, isBoardFull, isWinLength, lastLandedCell, other, shouldBuzz, similarColors, sizeOfCells, SUPER_CELLS, timerRemaining, C4_PALETTE, type Board, type GameTimer, type MoveOutcome, type Player } from './connect4'

// Play one move, asserting the column was not full.
function play(board: Board, col: number, player: Player): Board {
  const out = applyMove(board, col, player)
  expect(out).not.toBeNull()
  return out!.board
}

// A full-board pattern with no four in a row anywhere: player at (row, col) is
// (row + floor(col / 2)) % 2. Rows alternate, every horizontal run is at most
// two, and both diagonal directions never repeat a player four times.
function patternBoard(): Board {
  const board = emptyBoard()
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < COLS; c++) {
      board[r * COLS + c] = ((r + Math.floor(c / 2)) % 2) as Player
    }
  }
  return board
}

describe('emptyBoard', () => {
  it('has 42 empty cells', () => {
    const board = emptyBoard()
    expect(board).toHaveLength(42)
    expect(isBoardFull(board)).toBe(false)
  })
})

describe('other', () => {
  it('swaps the players', () => {
    expect(other(0)).toBe(1)
    expect(other(1)).toBe(0)
  })
})

describe('applyMove', () => {
  it('drops into the lowest empty cell of the column', () => {
    let board = play(emptyBoard(), 3, 0)
    board = play(board, 3, 1)
    expect(board[5 * COLS + 3]).toBe(0)
    expect(board[4 * COLS + 3]).toBe(1)
  })

  it('returns null for a full column or a column off the board', () => {
    let board = emptyBoard()
    for (let i = 0; i < 6; i++) board = play(board, 2, i % 2 === 0 ? 0 : 1)
    expect(applyMove(board, 2, 0)).toBeNull()
    expect(applyMove(board, -1, 0)).toBeNull()
    expect(applyMove(board, COLS, 0)).toBeNull()
  })

  it('wins with four across the bottom row', () => {
    let board = emptyBoard()
    board = play(board, 0, 1)
    board = play(board, 1, 1)
    board = play(board, 2, 1)
    // Filler moves so the next drop is player 1's turn is not needed: applyMove
    // takes the player explicitly.
    const out = applyMove(board, 3, 1)!
    expect(out.status).toBe('won')
    expect(out.winner).toBe(1)
    expect(out.winLine).toEqual([5 * COLS + 0, 5 * COLS + 1, 5 * COLS + 2, 5 * COLS + 3])
    expect(out.nextTurn).toBe(0)
  })

  it('wins with four down a column', () => {
    let board = emptyBoard()
    board = play(board, 0, 0)
    board = play(board, 1, 1)
    board = play(board, 0, 0)
    board = play(board, 1, 1)
    board = play(board, 0, 0)
    board = play(board, 1, 1)
    const out = applyMove(board, 0, 0)!
    expect(out.status).toBe('won')
    expect(out.winner).toBe(0)
    expect(out.winLine).toEqual([2 * COLS + 0, 3 * COLS + 0, 4 * COLS + 0, 5 * COLS + 0])
  })

  it('wins with four on a diagonal', () => {
    // The classic diagonal: player 0 gets (5,0), (4,1), (3,2), (2,3).
    const columns = [0, 1, 1, 2, 2, 3, 0, 1, 2, 0, 3, 3, 1, 2, 3]
    let board = emptyBoard()
    let out: MoveOutcome | null = null
    columns.forEach((col, i) => {
      const player = (i % 2) as Player
      const res = applyMove(board, col, player)
      expect(res).not.toBeNull()
      if (res!.status === 'won') out = res
      board = res!.board
    })
    expect(out).not.toBeNull()
    expect(out!.winner).toBe(0)
    expect(out!.winLine).toEqual([2 * COLS + 3, 3 * COLS + 2, 4 * COLS + 1, 5 * COLS + 0])
  })

  it('does not win with only three in a row', () => {
    let board = emptyBoard()
    board = play(board, 0, 1)
    board = play(board, 1, 1)
    board = play(board, 2, 1)
    board = play(board, 3, 0)
    const out = applyMove(board, 3, 1)!
    expect(out.status).toBe('playing')
    expect(out.winLine).toBeNull()
  })

  it('ends in a draw when the last cell fills the board without a win', () => {
    const board = patternBoard()
    // Empty the bottom-right cell, then drop player 0 (its pattern value) there.
    board[5 * COLS + 6] = null
    const out = applyMove(board, 6, 0)!
    expect(out.status).toBe('draw')
    expect(out.winner).toBeNull()
    expect(out.winLine).toBeNull()
    expect(isBoardFull(out.board)).toBe(true)
  })

  it('the pattern board itself has no win anywhere', () => {
    const board = patternBoard()
    for (let r = 0; r < 6; r++) {
      for (let c = 0; c < COLS; c++) {
        expect(findWinLine(board, r, c)).toBeNull()
      }
    }
  })
})

describe('findWinLine', () => {
  it('returns null on an empty cell', () => {
    expect(findWinLine(emptyBoard(), 3, 3)).toBeNull()
  })
})

describe('similarColors', () => {
  it('flags the same color', () => {
    expect(similarColors('#6366f1', '#6366f1')).toBe(true)
  })

  it('flags purple next to blue', () => {
    expect(similarColors('#6366f1', '#3b82f6')).toBe(true)
  })

  it('does not flag clearly different colors', () => {
    expect(similarColors('#6366f1', '#10b981')).toBe(false)
    expect(similarColors('#ef4444', '#3b82f6')).toBe(false)
  })

  it('does not flag malformed input', () => {
    expect(similarColors('not a color', '#6366f1')).toBe(false)
  })
})

describe('defaultGameColors', () => {
  it('keeps the Calbud colors when they differ', () => {
    expect(defaultGameColors('#6366f1', '#10b981')).toEqual(['#6366f1', '#10b981'])
  })

  it('falls back to red and blue when they are too similar', () => {
    expect(defaultGameColors('#6366f1', '#3b82f6')).toEqual([C4_PALETTE[0], C4_PALETTE[1]])
    expect(defaultGameColors('#ef4444', '#dc2626')).toEqual([C4_PALETTE[0], C4_PALETTE[1]])
  })
})

describe('defaultColorsOrdered', () => {
  it('orders the pair by player_one: the player_one person is player 0', () => {
    expect(defaultColorsOrdered(true, '#ff0000', '#00ff00')).toEqual(['#ff0000', '#00ff00'])
    expect(defaultColorsOrdered(false, '#ff0000', '#00ff00')).toEqual(['#00ff00', '#ff0000'])
  })

  it('passes a resolved palette pair through in whichever order the caller gave', () => {
    // The similar-colors fallback is resolved before ordering, so the pair
    // is passed through as-is in both directions.
    expect(defaultColorsOrdered(true, C4_PALETTE[0], C4_PALETTE[1])).toEqual([C4_PALETTE[0], C4_PALETTE[1]])
    expect(defaultColorsOrdered(false, C4_PALETTE[0], C4_PALETTE[1])).toEqual([C4_PALETTE[1], C4_PALETTE[0]])
  })
})

describe('discGradient', () => {
  it('builds a three-stop radial gradient around the flat color', () => {
    const g = discGradient('#ef4444')
    expect(g).not.toBeNull()
    expect(g!.startsWith('radial-gradient(circle at 33% 28%')).toBe(true)
    expect(g!.match(/hsl\(/g)).toHaveLength(3)
    expect(g!.includes('hsl(0.0')).toBe(true) // red keeps its hue
  })

  it('keeps the hue of a non-red color', () => {
    expect(discGradient('#10b981')!.includes('hsl(160')).toBe(true)
  })

  it('returns null for malformed input', () => {
    expect(discGradient('not a color')).toBeNull()
  })
})

describe('timerRemaining', () => {
  const timer: GameTimer = { seconds: 300, times: [300, 300], last: '2026-12-12T08:00:00.000Z' }

  it('burns only the side to move while playing', () => {
    const now = Date.parse('2026-12-12T08:00:10.000Z')
    expect(timerRemaining(timer, 0, 'playing', now)).toEqual([290, 300])
    expect(timerRemaining(timer, 1, 'playing', now)).toEqual([300, 290])
  })

  it('freezes both clocks once the game is over', () => {
    const now = Date.parse('2026-12-12T08:05:00.000Z')
    expect(timerRemaining(timer, 0, 'timeout', now)).toEqual([300, 300])
    expect(timerRemaining(timer, 1, 'won', now)).toEqual([300, 300])
  })

  it('never goes below zero', () => {
    const now = Date.parse('2026-12-12T09:00:00.000Z')
    expect(timerRemaining(timer, 0, 'playing', now)).toEqual([0, 300])
  })
})

describe('formatClock', () => {
  it('formats seconds as m:ss, rounded up', () => {
    expect(formatClock(215)).toBe('3:35')
    expect(formatClock(60)).toBe('1:00')
    expect(formatClock(59.2)).toBe('1:00')
    expect(formatClock(0)).toBe('0:00')
  })
})

describe('shouldBuzz', () => {
  it('buzzes only when the turn changes hands', () => {
    expect(shouldBuzz(0, 1)).toBe(true)
    expect(shouldBuzz(1, 0)).toBe(true)
    expect(shouldBuzz(0, 0)).toBe(false)
    expect(shouldBuzz(null, 0)).toBe(false)
    expect(shouldBuzz(0, null)).toBe(false)
  })
})

describe('lastLandedCell', () => {
  it('returns the topmost disc of the column — the one that landed last', () => {
    // Column 3: player 0 drops first (bottom), player 1 on top of it.
    let board = play(emptyBoard(), 3, 0)
    board = play(board, 3, 1)
    // The freshest disc is the top one (row 4), not the bottom one (row 5).
    expect(lastLandedCell(board, 3)).toBe(4 * COLS + 3)
  })

  it('returns the only disc of a column with one drop', () => {
    const board = play(emptyBoard(), 2, 1)
    expect(lastLandedCell(board, 2)).toBe(5 * COLS + 2)
  })

  it('returns null for an empty column', () => {
    expect(lastLandedCell(emptyBoard(), 0)).toBeNull()
  })
})

describe('super board (10 x 8)', () => {
  // The super board is 10 columns x 8 rows = 80 cells: index = row * 10 + col.
  it('emptyBoard builds 80 empty cells', () => {
    const board = emptyBoard('super')
    expect(board).toHaveLength(SUPER_CELLS)
    expect(board.every((cell) => cell === null)).toBe(true)
  })

  it('dimsFor reads the dimensions from the board length', () => {
    expect(dimsFor(emptyBoard())).toEqual({ rows: 6, cols: 7 })
    expect(dimsFor(emptyBoard('super'))).toEqual({ rows: 8, cols: 10 })
  })

  it('sizeOfCells reads the size from the board length', () => {
    expect(sizeOfCells(emptyBoard())).toBe('standard')
    expect(sizeOfCells(emptyBoard('super'))).toBe('super')
  })

  it('applyMove drops into the lowest empty cell of an 8-row column', () => {
    const out = applyMove(emptyBoard('super'), 0, 0)
    expect(out).not.toBeNull()
    expect(out!.board[7 * 10 + 0]).toBe(0)
    expect(out!.status).toBe('playing')
    expect(out!.nextTurn).toBe(1)
    // The next drop in the column stacks on top of it.
    const stacked = applyMove(out!.board, 0, 1)
    expect(stacked!.board[6 * 10 + 0]).toBe(1)
  })

  it('rejects a full column or a column off the super board', () => {
    const board = emptyBoard('super')
    // Fill column 9 (indices 7, 17, ..., 77) completely.
    for (let r = 0; r < 8; r++) board[r * 10 + 9] = r % 2 === 0 ? 0 : 1
    expect(applyMove(board, 9, 0)).toBeNull()
    expect(applyMove(board, 10, 0)).toBeNull()
  })

  it('wins with four across the bottom row', () => {
    const board = emptyBoard('super')
    board[7 * 10 + 0] = 0
    board[7 * 10 + 1] = 0
    board[7 * 10 + 2] = 0
    const out = applyMove(board, 3, 0)
    expect(out!.status).toBe('won')
    expect(out!.winner).toBe(0)
    expect(out!.winLine).toEqual([70, 71, 72, 73])
  })

  it('wins with four down a column', () => {
    const board = emptyBoard('super')
    board[4 * 10 + 5] = 1
    board[5 * 10 + 5] = 1
    board[6 * 10 + 5] = 1
    const out = applyMove(board, 5, 1)
    expect(out!.status).toBe('won')
    expect(out!.winner).toBe(1)
    expect(out!.winLine).toEqual([45, 55, 65, 75])
  })

  it('wins with four on a diagonal', () => {
    // The down-right diagonal through (4,4), (5,5), (6,6); the drop at
    // column 7 lands at (7,7) and completes it.
    const board = emptyBoard('super')
    board[4 * 10 + 4] = 0
    board[5 * 10 + 5] = 0
    board[6 * 10 + 6] = 0
    const out = applyMove(board, 7, 0)
    expect(out!.status).toBe('won')
    expect(out!.winLine).toEqual([44, 55, 66, 77])
  })

  it('lastLandedCell scans the 8 rows of a column', () => {
    const board = emptyBoard('super')
    board[7 * 10 + 5] = 0
    expect(lastLandedCell(board, 5)).toBe(75)
    expect(lastLandedCell(board, 6)).toBeNull()
  })
})

describe('win length (connect less / connect more)', () => {
  it('isWinLength accepts 3, 4 and 5 only', () => {
    expect(isWinLength(3)).toBe(true)
    expect(isWinLength(4)).toBe(true)
    expect(isWinLength(5)).toBe(true)
    expect(isWinLength(2)).toBe(false)
    expect(isWinLength(6)).toBe(false)
    expect(isWinLength('4')).toBe(false)
    expect(isWinLength(null)).toBe(false)
  })

  it('wins with three in a row when the rule is 3', () => {
    let board = emptyBoard()
    board = play(board, 0, 1)
    board = play(board, 1, 0)
    board = play(board, 2, 0)
    const out = applyMove(board, 3, 0, 3)!
    expect(out.status).toBe('won')
    expect(out.winner).toBe(0)
    // The run is the three equal cells around the drop: columns 1-3.
    expect(out.winLine).toEqual([5 * COLS + 1, 5 * COLS + 2, 5 * COLS + 3])
  })

  it('does not win with three in a row under the classic rule of 4', () => {
    let board = emptyBoard()
    board = play(board, 0, 1)
    board = play(board, 1, 0)
    board = play(board, 2, 0)
    const out = applyMove(board, 3, 0)!
    expect(out.status).toBe('playing')
    expect(out.winLine).toBeNull()
  })

  it('does not win with four in a row when the rule is 5', () => {
    let board = emptyBoard()
    board = play(board, 0, 1)
    board = play(board, 1, 0)
    board = play(board, 2, 0)
    board = play(board, 3, 0)
    const out = applyMove(board, 4, 0, 5)!
    expect(out.status).toBe('playing')
    expect(out.winLine).toBeNull()
  })

  it('wins with five across the bottom when the rule is 5', () => {
    let board = emptyBoard()
    board = play(board, 0, 1)
    board = play(board, 1, 0)
    board = play(board, 2, 0)
    board = play(board, 3, 0)
    board = play(board, 4, 0)
    const out = applyMove(board, 5, 0, 5)!
    expect(out.status).toBe('won')
    expect(out.winLine).toEqual([5 * COLS + 1, 5 * COLS + 2, 5 * COLS + 3, 5 * COLS + 4, 5 * COLS + 5])
  })

  it('wins with a vertical three when the rule is 3', () => {
    const board = emptyBoard()
    board[3 * COLS + 2] = 1
    board[4 * COLS + 2] = 1
    const out = applyMove(board, 2, 1, 3)!
    expect(out.status).toBe('won')
    expect(out.winLine).toEqual([3 * COLS + 2, 4 * COLS + 2, 5 * COLS + 2])
  })

  it('findWinLine honors the win length', () => {
    let board = emptyBoard()
    board = play(board, 0, 1)
    board = play(board, 1, 1)
    board = play(board, 2, 1)
    // Three equal cells: a win at length 3, not at the classic 4.
    expect(findWinLine(board, 5, 1, 3)).not.toBeNull()
    expect(findWinLine(board, 5, 1)).toBeNull()
    expect(findWinLine(board, 5, 1, 4)).toBeNull()
  })
})