import { isRecord } from './localGame'
import { findLine } from './lineSearch'

// Tic Tac Toe rules, kept apart from the screen so they can be tested. The
// board is square, row by row: 0 is empty, 1 is player 0, 2 is player 1. Its
// length tells its size. 3 x 3 needs three in a row; the bigger boards need
// four, because three there is a sure win for whoever starts.
//
// In the "vanishing" game each side keeps only as many marks as it needs in a
// row: placing one more takes that side's oldest mark off the board. `marks`
// lists the marked cells, oldest first, to know which one goes.

export const TIC_TAC_TOE_SIZES = [3, 4, 5] as const
export type TicTacToeSize = (typeof TIC_TAC_TOE_SIZES)[number]
export const TIC_TAC_TOE_RULES = ['classic', 'vanishing'] as const
export type TicTacToeRules = (typeof TIC_TAC_TOE_RULES)[number]
export const TIC_TAC_TOE_CHOICES = { size: TIC_TAC_TOE_SIZES, rules: TIC_TAC_TOE_RULES }

export type Player = 0 | 1

export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export type TicTacToeCell = 0 | 1 | 2
export type TicTacToeBoard = TicTacToeCell[]

export interface TicTacToeState {
  board: TicTacToeBoard
  turn: Player
  // Both missing in a classic game.
  rules?: TicTacToeRules
  marks?: number[]
}

export type TicTacToeStatus = 'playing' | 'finished'

export interface TicTacToeLastMove {
  player: Player
  cell: number
}

export interface TicTacToeMoveResult {
  board: TicTacToeBoard
  marks: number[]
  turn: Player
  finished: boolean
  // Null for a draw; finished distinguishes that from a game in progress.
  winner: Player | null
  winLine: number[] | null
}

export const sizeOfTicTacToe = (board: TicTacToeBoard): TicTacToeSize =>
  TIC_TAC_TOE_SIZES.find((size) => size * size === board.length) ?? 3

export const winLengthOf = (size: TicTacToeSize): number => (size === 3 ? 3 : 4)

export function startingBoard(size: TicTacToeSize = 3): TicTacToeBoard {
  return Array(size * size).fill(0)
}

export function cellToCoord(cell: number, size: number = 3): string {
  return `${'ABCDE'[cell % size]}${Math.floor(cell / size) + 1}`
}

export function legalMoves(board: TicTacToeBoard): number[] {
  return board.flatMap((value, cell) => (value === 0 ? [cell] : []))
}

export function findTicTacToeWinLine(board: TicTacToeBoard, player: Player): number[] | null {
  const size = sizeOfTicTacToe(board)
  return findLine(board, size, winLengthOf(size), player === 0 ? 1 : 2)
}

// The mark that leaves the board when `player` places the next one, or null.
export function vanishingCell({ board, rules, marks = [] }: TicTacToeState, player: Player): number | null {
  if (rules !== 'vanishing') return null
  const own = marks.filter((cell) => board[cell] === (player === 0 ? 1 : 2))
  return own.length >= winLengthOf(sizeOfTicTacToe(board)) ? own[0] : null
}

export function ticTacToeScores(board: TicTacToeBoard): [number, number] {
  let one = 0
  let two = 0
  for (const cell of board) {
    if (cell === 1) one++
    else if (cell === 2) two++
  }
  return [one, two]
}

// One move for the player to move, or null when the cell is taken. A line wins
// immediately; a full board without one is a draw.
export function applyTicTacToeMove(state: TicTacToeState, cell: number): TicTacToeMoveResult | null {
  if (state.board[cell] !== 0) return null
  const mover = state.turn
  const board = state.board.slice()
  const gone = vanishingCell(state, mover)
  if (gone !== null) board[gone] = 0
  board[cell] = mover === 0 ? 1 : 2
  const marks = [...(state.marks ?? []).filter((c) => c !== gone), cell]
  const winLine = findTicTacToeWinLine(board, mover)
  const finished = winLine !== null || !board.includes(0)
  return {
    board,
    marks,
    turn: finished ? mover : other(mover),
    finished,
    winner: winLine !== null ? mover : null,
    winLine,
  }
}

// Validate data read from Supabase or localStorage. A malformed saved game
// means "no game" on the screen rather than a crash.
export function isTicTacToeBoard(value: unknown): value is TicTacToeBoard {
  return (
    Array.isArray(value) &&
    TIC_TAC_TOE_SIZES.some((size) => size * size === value.length) &&
    value.every((cell) => cell === 0 || cell === 1 || cell === 2)
  )
}

// The marks' order is only needed in the vanishing game, where every marked
// cell must be listed once.
export function isTicTacToeMarks(value: unknown, board: TicTacToeBoard): value is number[] {
  return (
    Array.isArray(value) &&
    new Set(value).size === value.length &&
    value.length === board.length - legalMoves(board).length &&
    value.every((cell) => typeof cell === 'number' && (board[cell] === 1 || board[cell] === 2))
  )
}

export function isTicTacToeState(value: unknown): value is TicTacToeState {
  if (!isRecord(value)) return false
  return isTicTacToeBoard(value.board) && (value.turn === 0 || value.turn === 1)
}

export function isTicTacToeLastMove(value: unknown): value is TicTacToeLastMove {
  if (!isRecord(value)) return false
  return (
    (value.player === 0 || value.player === 1) &&
    typeof value.cell === 'number' &&
    Number.isInteger(value.cell) &&
    value.cell >= 0 &&
    value.cell < 25
  )
}
