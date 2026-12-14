// Connect Four rules, kept apart from the screen so they can be tested.
// The board is row-major: index = row * cols + col, row 0 is the top. A cell
// holds 0 (player one), 1 (player two) or null (empty). There are two sizes:
// the standard 7 x 6 board (42 cells) and the super 10 x 8 board (80 cells).
// Everything derives its dimensions from the board's own length.

import type { BoardSize } from './boardSize'

export const ROWS = 6
export const COLS = 7
export const CELLS = ROWS * COLS

// The super board: 10 columns x 8 rows = 80 cells.
export const SUPER_ROWS = 8
export const SUPER_COLS = 10
export const SUPER_CELLS = SUPER_ROWS * SUPER_COLS

export interface BoardDims {
  rows: number
  cols: number
}

// The board's dimensions: an 80-cell board is the super board, anything
// else the standard 42-cell board.
export function dimsFor(board: Board): BoardDims {
  return board.length === SUPER_CELLS
    ? { rows: SUPER_ROWS, cols: SUPER_COLS }
    : { rows: ROWS, cols: COLS }
}

export function sizeOfCells(cells: Board): BoardSize {
  return cells.length === SUPER_CELLS ? 'super' : 'standard'
}

export type Player = 0 | 1
export type Cell = Player | null
export type Board = Cell[]
export type GameStatus = 'playing' | 'won' | 'draw' | 'timeout'

// How many in a row win the game: 3 ("connect less"), 4 (classic Connect
// Four) or 5 ("connect more"). Picked before the game starts: a shared game
// stores it on its row (win_length), a computer game remembers the device's
// pick (see winLength.ts). Anything missing counts as 4.
export type WinLength = 3 | 4 | 5
export const WIN_LENGTHS = [3, 4, 5] as const
export const DEFAULT_WIN_LENGTH: WinLength = 4

export const isWinLength = (value: unknown): value is WinLength =>
  value === 3 || value === 4 || value === 5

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

// Disc colors chosen inside the game ("#hex" per player). Missing keys mean
// "derive from the two people's Calbud colors" (see defaultGameColors).
export type DiscColors = Partial<Record<Player, string>>

// The game's own palette for the in-game picker; independent of the Calbud
// person colors, so it is plain constants here rather than CSS variables.
export const C4_PALETTE = [
  '#ef4444', '#3b82f6', '#2f855a', '#eab308',
  '#8b5cf6', '#f97316', '#ec4899', '#14b8a6',
] as const

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return null
  const n = Number.parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// True when two colors are close enough that people would mix them up
// (the same color, or e.g. purple next to blue).
export function similarColors(a: string, b: string): boolean {
  const rgbA = hexToRgb(a)
  const rgbB = hexToRgb(b)
  if (!rgbA || !rgbB) return false
  const dist = Math.hypot(rgbA[0] - rgbB[0], rgbA[1] - rgbB[1], rgbA[2] - rgbB[2])
  return dist < 90
}

// The colors to use when nobody picked one: the two Calbud colors, or the
// generic red/blue pair when they are too similar to tell apart.
export function defaultGameColors(calbudA: string, calbudB: string): [string, string] {
  return similarColors(calbudA, calbudB) ? [C4_PALETTE[0], C4_PALETTE[1]] : [calbudA, calbudB]
}

/** Orders the two default disc colors by who is player_one: index 0 is the
    player_one person's color (or the palette pair when theirs are too
    similar to tell apart). The pair handed in is already resolved by
    defaultGameColors, so this only fixes WHICH side each color belongs
    to — player 0 is player_one, which is not always "me". */
export function defaultColorsOrdered(playerOneIsMe: boolean, calbudA: string, calbudB: string): [string, string] {
  return playerOneIsMe ? [calbudA, calbudB] : [calbudB, calbudA]
}

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, n))
}

function rgbToHsl([r, g, b]: [number, number, number]): [number, number, number] {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l * 100]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h: number
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60
  else if (max === gn) h = ((bn - rn) / d + 2) * 60
  else h = ((rn - gn) / d + 4) * 60
  return [h, s * 100, l * 100]
}

// A glossy CSS gradient for a disc: lighter at the top-left, the flat color
// in the middle, darker at the bottom-right. Returns null for malformed input
// so the caller can fall back to a flat color.
export function discGradient(hex: string): string | null {
  const rgb = hexToRgb(hex)
  if (!rgb) return null
  const [h, s, l] = rgbToHsl(rgb)
  const hsl = (dl: number) => `hsl(${h.toFixed(1)} ${clampPct(s).toFixed(1)}% ${clampPct(l + dl).toFixed(1)}%)`
  return `radial-gradient(circle at 33% 28%, ${hsl(22)} 8%, ${hsl(0)} 55%, ${hsl(-18)})`
}

export function emptyBoard(size: BoardSize = 'standard'): Board {
  return Array<Cell>(size === 'super' ? SUPER_CELLS : CELLS).fill(null)
}

// A chess-style clock for the game: every player starts with `seconds`,
// `times` holds what is left, and `last` is when the side to move's clock
// last ran. A null timer (the column holds null) means no clock this game.
export interface GameTimer {
  seconds: number
  times: [number, number]
  last: string
}

// Seconds left for both players. Only the side to move's clock burns while
// the game is still playing; a finished game shows the stored times as they are.
export function timerRemaining(timer: GameTimer, turn: Player, status: GameStatus, nowMs: number): [number, number] {
  const times: [number, number] = [timer.times[0], timer.times[1]]
  if (status === 'playing') {
    const elapsed = Math.max(0, (nowMs - Date.parse(timer.last)) / 1000)
    times[turn] = Math.max(0, times[turn] - elapsed)
  }
  return times
}

// Total seconds as "m:ss", rounded up so a clock never shows below what is left.
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// True when the turn just changed hands, so the screen can buzz for the
// player whose turn it became.
export function shouldBuzz(prevTurn: Player | null, nextTurn: Player | null): boolean {
  return prevTurn !== null && nextTurn !== null && prevTurn !== nextTurn
}

export function isBoardFull(board: Board): boolean {
  return board.every((c) => c !== null)
}

// Every run reaching the win length through (row, col), or null. Only the
// run that holds the last move matters after a drop, but a full scan is
// handy in tests. winLength defaults to the classic 4.
export function findWinLine(board: Board, row: number, col: number, winLength: number = DEFAULT_WIN_LENGTH): number[] | null {
  const { rows, cols } = dimsFor(board)
  const player = board[row * cols + col]
  if (player === null) return null
  const directions = [
    [0, 1], // across
    [1, 0], // down
    [1, 1], // down-right diagonal
    [1, -1], // down-left diagonal
  ]
  for (const [dr, dc] of directions) {
    const line = [row * cols + col]
    for (const sign of [1, -1]) {
      let r = row + dr * sign
      let c = col + dc * sign
      while (r >= 0 && r < rows && c >= 0 && c < cols && board[r * cols + c] === player) {
        if (sign === 1) line.push(r * cols + c)
        else line.unshift(r * cols + c)
        r += dr * sign
        c += dc * sign
      }
    }
    if (line.length >= winLength) return line
  }
  return null
}

// Drop a disc for `player` in `col`. Null when the column is full. winLength
// is how many in a row win; it defaults to the classic 4.
export function applyMove(board: Board, col: number, player: Player, winLength: number = DEFAULT_WIN_LENGTH): MoveOutcome | null {
  const { rows, cols } = dimsFor(board)
  if (col < 0 || col >= cols) return null
  let row = -1
  for (let r = rows - 1; r >= 0; r--) {
    if (board[r * cols + col] === null) {
      row = r
      break
    }
  }
  if (row < 0) return null
  const next = [...board]
  next[row * cols + col] = player
  const winLine = findWinLine(next, row, col, winLength)
  const status: GameStatus = winLine ? 'won' : isBoardFull(next) ? 'draw' : 'playing'
  return {
    board: next,
    nextTurn: other(player),
    status,
    winner: winLine ? player : null,
    winLine,
  }
}

// The cell of the disc that landed last in a column. Discs stack from the
// bottom, so the topmost filled cell is the freshest one; null when the
// column has no discs.
export function lastLandedCell(board: Board, col: number): number | null {
  const { rows, cols } = dimsFor(board)
  for (let r = 0; r < rows; r += 1) {
    const i = r * cols + col
    if (board[i] !== null) return i
  }
  return null
}