import { isRecord } from './localGame'

// Gomoku (five-in-a-row) rules, kept apart from the screen so they can be
// tested. The board is 10 x 10, row-major: index = row * 10 + col, row 0 is
// the top. A cell is 0 (empty) or a stone: 1 for player 0, 2 for player 1.
// Player 0 always moves first. The screen maps the two stone colours to the
// two players, so the rules stay colour-agnostic.
//
// A move simply places a stone on an empty cell and passes the turn to the
// other player (there are no passes: whoever is to move must move). The first
// player to line up WIN_LENGTH stones of their own in a straight line —
// horizontal, vertical or diagonal — wins. When the board fills up with no
// line, the side with more stones wins and an exact tie is a draw.

export const GO_ROWS = 10
export const GO_COLS = 10
export const GO_CELLS = GO_ROWS * GO_COLS
export const WIN_LENGTH = 5

export type Player = 0 | 1

export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export type GomokuCell = 0 | 1 | 2

export type GomokuBoard = GomokuCell[]

export interface GomokuState {
  board: GomokuBoard
  turn: Player
}

export type GomokuStatus = 'playing' | 'finished'

// The last placement on the row, so the waiting phone can ring the stone that
// landed (and no turn marker is needed — the turn always alternates).
export interface GomokuLastMove {
  player: Player
  cell: number
}

// Board coordinates the way players read them: column a-j, row 1-10.
export function cellToCoord(cell: number): string {
  const col = 'abcdefghij'[cell % GO_COLS]
  const row = Math.floor(cell / GO_COLS) + 1
  return `${col}${row}`
}

// The four lines a winning run can lie on: horizontal, vertical and the two
// diagonals.
const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
]

const inBounds = (row: number, col: number): boolean =>
  row >= 0 && row < GO_ROWS && col >= 0 && col < GO_COLS

// The empty opening: every cell empty, player 0 to move first.
export function emptyGomokuBoard(): GomokuBoard {
  return Array(GO_CELLS).fill(0)
}

export const emptyGomokuState = (): GomokuState => ({ board: emptyGomokuBoard(), turn: 0 })

// The stones of a player in one direction through `cell`: run one way from the
// cell, then the other, gathering every connected stone of that player (the
// cell itself is counted first).
function stonesThrough(board: GomokuBoard, cell: number, dr: number, dc: number, player: GomokuCell): number[] {
  const out: number[] = [cell]
  let r = Math.floor(cell / GO_COLS) + dr
  let c = cell % GO_COLS + dc
  while (inBounds(r, c) && board[r * GO_COLS + c] === player) {
    out.push(r * GO_COLS + c)
    r += dr
    c += dc
  }
  r = Math.floor(cell / GO_COLS) - dr
  c = cell % GO_COLS - dc
  while (inBounds(r, c) && board[r * GO_COLS + c] === player) {
    out.unshift(r * GO_COLS + c)
    r -= dr
    c -= dc
  }
  return out
}

// Every empty cell: a legal move is an open spot, so a game that ends on a
// full board can still be finished.
export function legalMoves(board: GomokuBoard, player: Player): number[] {
  const moves: number[] = []
  for (let cell = 0; cell < GO_CELLS; cell++) {
    if (board[cell] === 0) moves.push(cell)
  }
  return moves
}

// A stone placed at `cell` for `player` would make a line of WIN_LENGTH: it
// wins the game.
export function makesFive(board: GomokuBoard, cell: number, player: GomokuCell): boolean {
  if (board[cell] !== 0) return false
  const board2 = board.slice()
  board2[cell] = player
  for (const [dr, dc] of DIRECTIONS) {
    if (stonesThrough(board2, cell, dr, dc, player).length >= WIN_LENGTH) return true
  }
  return false
}

// The stones of the winning line through the just-played `cell`, or [] when
// that cell is not part of a winning line.
export function winningLine(board: GomokuBoard, cell: number): number[] {
  const player = board[cell]
  if (player === 0) return []
  for (const [dr, dc] of DIRECTIONS) {
    const line = stonesThrough(board, cell, dr, dc, player)
    if (line.length >= WIN_LENGTH) return line
  }
  return []
}

// Disc counts per player index.
export function gomokuScores(board: GomokuBoard): [number, number] {
  let one = 0
  let two = 0
  for (const cell of board) {
    if (cell === 1) one++
    else if (cell === 2) two++
  }
  return [one, two]
}

// True when neither side can move: the board is full.
export function gomokuGameOver(board: GomokuBoard): boolean {
  return legalMoves(board, 0).length === 0
}

export interface GomokuMoveResult {
  board: GomokuBoard
  // Whose turn it is next — always the other player, because turns alternate.
  turn: Player
  // True when this move ends the game.
  finished: boolean
  winner: Player | null
}

// One move for the player to move: place a stone, pass the turn, and say when
// the game is over (a line, a full board, or a tie). Null when the cell is not
// legal.
export function applyGomokuMove(state: GomokuState, cell: number): GomokuMoveResult | null {
  if (!Number.isInteger(cell) || cell < 0 || cell >= GO_CELLS || state.board[cell] !== 0) return null
  const mover = state.turn
  const stone = (mover === 0 ? 1 : 2) as GomokuCell
  const board = state.board.slice()
  board[cell] = stone
  // Read the board as it now stands: a line of five through the just-placed
  // stone is the win. winningLine works on the placed stone directly, unlike
  // makesFive, which expects the stone to be unplaced.
  const line = winningLine(board, cell)
  const winner = line.length >= WIN_LENGTH ? mover : null
  const finished = winner !== null || gomokuGameOver(board)
  return { board, turn: other(mover), finished, winner }
}

// Validates a board read from a shared row or a localStorage save: 100 cells,
// each 0, 1 or 2. A malformed value means "no game" on the screen, never a
// crash.
export function isGomokuBoard(value: unknown): value is GomokuBoard {
  return (
    Array.isArray(value) &&
    value.length === GO_CELLS &&
    value.every((cell) => cell === 0 || cell === 1 || cell === 2)
  )
}

export function isGomokuLastMove(value: unknown): value is GomokuLastMove {
  if (!isRecord(value)) return false
  return (
    (value.player === 0 || value.player === 1) &&
    Number.isInteger(value.cell) &&
    typeof value.cell === 'number' &&
    (value.cell as number) >= 0 &&
    (value.cell as number) < GO_CELLS
  )
}
