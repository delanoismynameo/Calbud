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

// Disc colours chosen inside the game ("#hex" per player). Missing keys mean
// "derive from the two people's Calbud colours" (see defaultGameColors).
export type DiscColors = Partial<Record<Player, string>>

// The game's own palette for the in-game picker; independent of the Calbud
// person colours, so it is plain constants here rather than CSS variables.
export const C4_PALETTE = [
  '#ef4444', '#3b82f6', '#10b981', '#eab308',
  '#8b5cf6', '#f97316', '#ec4899', '#14b8a6',
] as const

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return null
  const n = Number.parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// True when two colours are close enough that people would mix them up
// (the same colour, or e.g. purple next to blue).
export function similarColors(a: string, b: string): boolean {
  const rgbA = hexToRgb(a)
  const rgbB = hexToRgb(b)
  if (!rgbA || !rgbB) return false
  const dist = Math.hypot(rgbA[0] - rgbB[0], rgbA[1] - rgbB[1], rgbA[2] - rgbB[2])
  return dist < 90
}

// The colours to use when nobody picked one: the two Calbud colours, or the
// generic red/blue pair when they are too similar to tell apart.
export function defaultGameColors(calbudA: string, calbudB: string): [string, string] {
  return similarColors(calbudA, calbudB) ? [C4_PALETTE[0], C4_PALETTE[1]] : [calbudA, calbudB]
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