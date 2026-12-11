// Connect Four rules, kept apart from the screen so they can be tested.
// The board is 42 cells, row-major: index = row * COLS + col, row 0 is the top.
// A cell holds 0 (player one), 1 (player two) or null (empty).

export const ROWS = 6
export const COLS = 7
export const CELLS = ROWS * COLS

export type Player = 0 | 1
export type Cell = Player | null
export type Board = Cell[]
export type GameStatus = 'playing' | 'won' | 'draw'

export interface MoveOutcome {
  board: Board
  nextTurn: Player
  status: GameStatus
  winner: Player | null
  // The four (or more) winning cell indices, or null while the game goes on.
  winLine: number[] | null
}

export function other(player: Player): Player {
  return player === 0 ? 1 : 0
}

export function emptyBoard(): Board {
  return Array<Cell>(CELLS).fill(null)
}

export function isBoardFull(board: Board): boolean {
  return board.every((c) => c !== null)
}

// Every run of 4+ equal cells through (row, col), or null. Only the run that
// holds the last move matters after a drop, but a full scan is handy in tests.
export function findWinLine(board: Board, row: number, col: number): number[] | null {
  const player = board[row * COLS + col]
  if (player === null) return null
  const directions = [
    [0, 1], // across
    [1, 0], // down
    [1, 1], // down-right diagonal
    [1, -1], // down-left diagonal
  ]
  for (const [dr, dc] of directions) {
    const line = [row * COLS + col]
    for (const sign of [1, -1]) {
      let r = row + dr * sign
      let c = col + dc * sign
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r * COLS + c] === player) {
        if (sign === 1) line.push(r * COLS + c)
        else line.unshift(r * COLS + c)
        r += dr * sign
        c += dc * sign
      }
    }
    if (line.length >= 4) return line
  }
  return null
}

// Drop a disc for `player` in `col`. Null when the column is full.
export function applyMove(board: Board, col: number, player: Player): MoveOutcome | null {
  if (col < 0 || col >= COLS) return null
  let row = -1
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r * COLS + col] === null) {
      row = r
      break
    }
  }
  if (row < 0) return null
  const next = [...board]
  next[row * COLS + col] = player
  const winLine = findWinLine(next, row, col)
  const status: GameStatus = winLine ? 'won' : isBoardFull(next) ? 'draw' : 'playing'
  return {
    board: next,
    nextTurn: other(player),
    status,
    winner: winLine ? player : null,
    winLine,
  }
}