import { isRecord } from './localGame'
import { linesOf } from './lineSearch'

// Gomoku rules, kept apart from the screen so they can be tested. The board is
// square, row by row: index = row * size + col, row 0 is the top. A cell is 0
// (empty) or a stone: 1 for player 0, 2 for player 1. The board's length tells
// its size, so nothing else has to carry it.
//
// A move places a stone on an empty cell and passes the turn. The first side
// to line up `win` stones in a straight line (row, column or diagonal) wins;
// a longer line counts too. A full board without a line is a draw.

export const GOMOKU_SIZES = [10, 13] as const
export type GomokuSize = (typeof GOMOKU_SIZES)[number]
export const GOMOKU_WIN_LENGTHS = [5, 4, 6] as const
export type GomokuWinLength = (typeof GOMOKU_WIN_LENGTHS)[number]
export const DEFAULT_WIN_LENGTH: GomokuWinLength = 5
export const GOMOKU_CHOICES = { size: GOMOKU_SIZES, win: GOMOKU_WIN_LENGTHS }

export type Player = 0 | 1

export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export type GomokuCell = 0 | 1 | 2

export type GomokuBoard = GomokuCell[]

export interface GomokuState {
  board: GomokuBoard
  turn: Player
}

export type GomokuStatus = 'playing' | 'finished'

// The last placement, so the waiting phone can ring the stone that landed.
export interface GomokuLastMove {
  player: Player
  cell: number
}

export const sizeOfGomoku = (board: GomokuBoard): GomokuSize =>
  GOMOKU_SIZES.find((size) => size * size === board.length) ?? 10

export const isGomokuWinLength = (value: unknown): value is GomokuWinLength =>
  GOMOKU_WIN_LENGTHS.some((length) => length === value)

// Board coordinates the way players read them: column a, b, c..., row 1, 2...
export function cellToCoord(cell: number, size: number = 10): string {
  return `${'abcdefghijklm'[cell % size]}${Math.floor(cell / size) + 1}`
}

export function emptyGomokuBoard(size: GomokuSize = 10): GomokuBoard {
  return Array(size * size).fill(0)
}

export function legalMoves(board: GomokuBoard): number[] {
  return board.flatMap((value, cell) => (value === 0 ? [cell] : []))
}

// Every stone of a winning line through `cell`, or [] when there is none. A
// line longer than `win` comes back whole.
export function winningLine(board: GomokuBoard, cell: number, win: number = DEFAULT_WIN_LENGTH): number[] {
  const stone = board[cell]
  if (stone === 0) return []
  const lines = linesOf(sizeOfGomoku(board), win).through[cell].filter((line) => line.every((c) => board[c] === stone))
  return [...new Set(lines.flat())].sort((a, b) => a - b)
}

// Stone counts per player index.
export function gomokuScores(board: GomokuBoard): [number, number] {
  return [board.filter((cell) => cell === 1).length, board.filter((cell) => cell === 2).length]
}

export interface GomokuMoveResult {
  board: GomokuBoard
  turn: Player
  finished: boolean
  // Null for a draw; `finished` tells that from a game in progress.
  winner: Player | null
}

// One move for the player to move. Null when the cell is not empty.
export function applyGomokuMove(state: GomokuState, cell: number, win: number = DEFAULT_WIN_LENGTH): GomokuMoveResult | null {
  if (state.board[cell] !== 0) return null
  const mover = state.turn
  const board = state.board.slice()
  board[cell] = mover === 0 ? 1 : 2
  const winner = winningLine(board, cell, win).length > 0 ? mover : null
  return { board, turn: other(mover), finished: winner !== null || !board.includes(0), winner }
}

// Checks a board read from a shared row or a saved game. A malformed value
// means "no game" on the screen, never a crash.
export function isGomokuBoard(value: unknown): value is GomokuBoard {
  return (
    Array.isArray(value) &&
    GOMOKU_SIZES.some((size) => size * size === value.length) &&
    value.every((cell) => cell === 0 || cell === 1 || cell === 2)
  )
}

export function isGomokuLastMove(value: unknown): value is GomokuLastMove {
  if (!isRecord(value)) return false
  return (
    (value.player === 0 || value.player === 1) &&
    typeof value.cell === 'number' &&
    Number.isInteger(value.cell) &&
    value.cell >= 0 &&
    value.cell < 169
  )
}
