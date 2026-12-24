import { isRecord } from './localGame'

// Reversi (Othello) rules, kept apart from the screen so they can be tested.
// The board is square, row-major: index = row * size + col, row 0 is the top.
// Its length tells its size (6, 8 or 10).
// A cell is 0 (empty) or a disc: 1 for player 0, 2 for player 1. Player 0
// always moves first; the screen maps colors to players (the side that
// started black is `started_by`), so the rules stay color-agnostic.
//
// A move is legal on an empty cell when at least one straight line of
// opponent discs, starting adjacent to it, ends at one of the mover's own
// discs; every disc in those lines flips. After a move, if the player to
// move next has no legal move but the mover does, the turn stays with the
// mover (a pass). When neither side can move — board full or stalemate —
// the game is over and the side with more discs wins; equal counts draw.
// In the "fewest" game the side with fewer discs wins instead.

export const REVERSI_SIZES = [8, 6, 10] as const
export type ReversiSize = (typeof REVERSI_SIZES)[number]
export const REVERSI_RULES = ['most', 'fewest'] as const
export type ReversiRules = (typeof REVERSI_RULES)[number]
export const REVERSI_CHOICES = { size: REVERSI_SIZES, rules: REVERSI_RULES }

export type Player = 0 | 1

export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export type ReversiCell = 0 | 1 | 2

export type ReversiBoard = ReversiCell[]

export interface ReversiState {
  board: ReversiBoard
  turn: Player
}

export type ReversiStatus = 'playing' | 'finished'

// The last action on the row, so the waiting phone can say what just
// happened: which cell was played, how many discs flipped, and whether the
// player to move next had to pass (the turn stayed with the mover).
export interface ReversiLastMove {
  player: Player
  cell: number
  flips: number
  passed: boolean
}

// The eight straight lines a disc can flip along.
const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
]

// The classic opening: player 0 (black) on e4 and d5, player 1 (white) on
// d4 and e5, so black's four opening moves are d3, c4, f5 and e6.
export function startingBoard(size: ReversiSize = 8): ReversiBoard {
  const board: ReversiCell[] = Array(size * size).fill(0)
  const mid = size / 2
  board[(mid - 1) * size + mid] = 1 // e4
  board[mid * size + mid - 1] = 1 // d5
  board[(mid - 1) * size + mid - 1] = 2 // d4
  board[mid * size + mid] = 2 // e5
  return board
}

export const sizeOfReversi = (board: ReversiBoard): ReversiSize =>
  REVERSI_SIZES.find((size) => size * size === board.length) ?? 8

// Board coordinates the way players read them: column a, b, c..., row 1, 2...
export function cellToCoord(cell: number, size: number = 8): string {
  return `${'abcdefghij'[cell % size]}${Math.floor(cell / size) + 1}`
}

// The discs a move at `cell` would flip, or [] when the cell is not a legal
// move for `player` (occupied, or no line of opponent discs ending at one
// of the mover's own).
export function flipsForMove(board: ReversiBoard, player: Player, cell: number): number[] {
  if (board[cell] !== 0) return []
  const size = sizeOfReversi(board)
  const row = Math.floor(cell / size)
  const col = cell % size
  const foe = (player === 0 ? 2 : 1) as ReversiCell
  const own = (player === 0 ? 1 : 2) as ReversiCell
  const flipped: number[] = []
  for (const [dr, dc] of DIRECTIONS) {
    const line: number[] = []
    let r = row + dr
    let c = col + dc
    while (r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === foe) {
      line.push(r * size + c)
      r += dr
      c += dc
    }
    if (line.length > 0 && r >= 0 && r < size && c >= 0 && c < size && board[r * size + c] === own) {
      flipped.push(...line)
    }
  }
  return flipped
}

// Every legal cell for `player`, in board order.
export function legalMoves(board: ReversiBoard, player: Player): number[] {
  const moves: number[] = []
  for (let cell = 0; cell < board.length; cell++) {
    if (flipsForMove(board, player, cell).length > 0) moves.push(cell)
  }
  return moves
}

// Disc counts per player index.
export function reversiScores(board: ReversiBoard): [number, number] {
  let one = 0
  let two = 0
  for (const cell of board) {
    if (cell === 1) one++
    else if (cell === 2) two++
  }
  return [one, two]
}

// True when neither side can move: the board is full, or a stalemate left
// discs on it with no legal move for anyone.
export function reversiGameOver(board: ReversiBoard): boolean {
  return legalMoves(board, 0).length === 0 && legalMoves(board, 1).length === 0
}

// The side with more discs wins, or with fewer in the "fewest" game; an exact
// tie is a draw (null).
export function reversiWinner(board: ReversiBoard, rules: ReversiRules = 'most'): Player | null {
  const [one, two] = reversiScores(board)
  if (one === two) return null
  return (one > two) === (rules === 'most') ? 0 : 1
}

export interface ReversiMoveResult {
  board: ReversiBoard
  // Whose turn it is next: the opponent, or the mover again after a pass.
  turn: Player
  // True when the player to move next had no legal move, so the turn stayed
  // with the mover.
  passed: boolean
  // True when the game is over after this move.
  finished: boolean
  flips: number
}

// One move for the player to move. Null when the cell is not legal.
export function applyReversiMove(state: ReversiState, cell: number): ReversiMoveResult | null {
  const mover = state.turn
  const flips = flipsForMove(state.board, mover, cell)
  if (flips.length === 0) return null
  const disc = (mover === 0 ? 1 : 2) as ReversiCell
  const board = state.board.slice() as ReversiCell[]
  board[cell] = disc
  for (const idx of flips) board[idx] = disc
  const foeHasMove = legalMoves(board, other(mover)).length > 0
  const moverHasMove = legalMoves(board, mover).length > 0
  if (!foeHasMove && !moverHasMove) {
    return { board, turn: mover, passed: false, finished: true, flips: flips.length }
  }
  if (!foeHasMove) {
    return { board, turn: mover, passed: true, finished: false, flips: flips.length }
  }
  return { board, turn: other(mover), passed: false, finished: false, flips: flips.length }
}

// Validates a board read from a shared row or a localStorage save: a known
// size, each cell 0, 1 or 2. A malformed value means "no game" on the screen, never a
// crash — shared rows have outlived their columns before.
export function isReversiBoard(value: unknown): value is ReversiBoard {
  return (
    Array.isArray(value) &&
    REVERSI_SIZES.some((size) => size * size === value.length) &&
    value.every((cell) => cell === 0 || cell === 1 || cell === 2)
  )
}

export function isReversiLastMove(value: unknown): value is ReversiLastMove {
  if (!isRecord(value)) return false
  return (
    (value.player === 0 || value.player === 1) &&
    Number.isInteger(value.cell) &&
    typeof value.cell === 'number' &&
    (value.cell as number) >= 0 &&
    (value.cell as number) < 100 &&
    typeof value.flips === 'number' &&
    typeof value.passed === 'boolean'
  )
}
