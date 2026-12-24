import { isRecord } from './localGame'

// Tic Tac Toe rules, kept apart from the screen so they can be tested.
// The board is nine cells in row-major order: 0 is empty, 1 is player 0,
// and 2 is player 1. Player 0 moves first; the screen alternates the starter
// between games so neither person always gets the first move.

export const TIC_TAC_TOE_CELLS = 9

export type Player = 0 | 1

export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export type TicTacToeCell = 0 | 1 | 2
export type TicTacToeBoard = TicTacToeCell[]

export interface TicTacToeState {
  board: TicTacToeBoard
  turn: Player
}

export type TicTacToeStatus = 'playing' | 'finished'

export interface TicTacToeLastMove {
  player: Player
  cell: number
}

export interface TicTacToeMoveResult {
  board: TicTacToeBoard
  turn: Player
  finished: boolean
  // Null for a draw; finished distinguishes that from a game in progress.
  winner: Player | null
  winLine: number[] | null
}

const WIN_LINES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
]

export function startingBoard(): TicTacToeBoard {
  return [0, 0, 0, 0, 0, 0, 0, 0, 0]
}

export const emptyTicTacToeState = (): TicTacToeState => ({ board: startingBoard(), turn: 0 })

export function cellToCoord(cell: number): string {
  const col = ['A', 'B', 'C'][cell % 3] ?? '?'
  const row = Math.floor(cell / 3) + 1
  return `${col}${row}`
}

export function legalMoves(board: TicTacToeBoard): number[] {
  const cells: number[] = []
  for (let cell = 0; cell < TIC_TAC_TOE_CELLS; cell++) {
    if (board[cell] === 0) cells.push(cell)
  }
  return cells
}

export function findTicTacToeWinLine(board: TicTacToeBoard, player: Player): number[] | null {
  const mark: TicTacToeCell = player === 0 ? 1 : 2
  for (const line of WIN_LINES) {
    if (line.every((cell) => board[cell] === mark)) return [...line]
  }
  return null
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

// One move for the player to move. An occupied or out-of-range cell is not a
// legal move. A line wins immediately; a full board without one is a draw.
export function applyTicTacToeMove(state: TicTacToeState, cell: number): TicTacToeMoveResult | null {
  if (!Number.isInteger(cell) || cell < 0 || cell >= TIC_TAC_TOE_CELLS || state.board[cell] !== 0) return null
  const mover = state.turn
  const mark: TicTacToeCell = mover === 0 ? 1 : 2
  const board = state.board.slice()
  board[cell] = mark
  const winLine = findTicTacToeWinLine(board, mover)
  const full = board.every((value) => value !== 0)
  const finished = winLine !== null || full
  return {
    board,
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
    value.length === TIC_TAC_TOE_CELLS &&
    value.every((cell) => cell === 0 || cell === 1 || cell === 2)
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
    value.cell < TIC_TAC_TOE_CELLS
  )
}