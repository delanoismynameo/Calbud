import { isRecord } from './localGame'

// Dots and Boxes rules, kept apart from the screen so they can be tested.
// The board is a 5 x 5 grid of squares (25 boxes) drawn between dots: 6 rows
// of 5 horizontal lines (indices 0-29) and 5 rows of 6 vertical lines
// (indices 30-59), 60 lines in all. A line is 0 (unclaimed) or an owner:
// 1 for player 0, 2 for player 1. The state also carries whose turn it is.
//
// A move claims one unclaimed line. When it completes the fourth side of a
// square, the mover takes that square and moves again. The game is over when
// every square is claimed; the side with more squares wins, and an odd
// number of squares taken can end in a tie (null).

export const DOTS_BOX_COLS = 5 // squares per side
export const DOTS_BOX_ROWS = 5
export const DOTS_BOXES = DOTS_BOX_COLS * DOTS_BOX_ROWS // 25
export const DOTS_H_ROWS = DOTS_BOX_ROWS + 1 // 6 dot rows carry horizontal lines
export const DOTS_H_LINES = DOTS_H_ROWS * DOTS_BOX_COLS // 30
export const DOTS_V_COLS = DOTS_BOX_COLS + 1 // 6 dot columns carry vertical lines
export const DOTS_V_LINES = DOTS_BOX_ROWS * DOTS_V_COLS // 30
export const DOTS_LINES = DOTS_H_LINES + DOTS_V_LINES // 60

export type Player = 0 | 1

export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export type DotsValue = 0 | 1 | 2

export interface DotsState {
  lines: DotsValue[]
  boxes: DotsValue[]
  turn: Player
}

export type DotsStatus = 'playing' | 'finished'

// The last line drawn on the row, so the waiting phone can ring it and say
// what just happened: which line, who drew it, and whether it took a square.
export interface DotsLastMove {
  player: Player
  line: number
  captured: boolean
}

export const emptyDotsState = (): DotsState => ({
  lines: Array(DOTS_LINES).fill(0),
  boxes: Array(DOTS_BOXES).fill(0),
  turn: 0,
})

// The horizontal line above square row `row` (0-5, the dot rows) at gap
// `col` (0-4).
export const horizontalLine = (row: number, col: number): number => row * DOTS_BOX_COLS + col

// The vertical line in square row `row` (0-4) at dot column `col` (0-5).
export const verticalLine = (row: number, col: number): number => DOTS_H_LINES + row * DOTS_V_COLS + col

// The four lines around square `box` (0-24, row-major: box = row * 5 + col).
export function linesOfBox(box: number): number[] {
  const row = Math.floor(box / DOTS_BOX_COLS)
  const col = box % DOTS_BOX_COLS
  return [
    horizontalLine(row, col),       // top
    horizontalLine(row + 1, col),   // bottom
    verticalLine(row, col),         // left
    verticalLine(row, col + 1),     // right
  ]
}

// The squares touching a line: one on a board edge, two inside. The inverse
// of linesOfBox, derived from the same index math.
export function boxesOfLine(line: number): number[] {
  if (line < DOTS_H_LINES) {
    const row = Math.floor(line / DOTS_BOX_COLS)
    const col = line % DOTS_BOX_COLS
    const boxes: number[] = []
    if (row > 0) boxes.push((row - 1) * DOTS_BOX_COLS + col) // the square above
    if (row < DOTS_BOX_ROWS) boxes.push(row * DOTS_BOX_COLS + col) // the square below
    return boxes
  }
  const v = line - DOTS_H_LINES
  const row = Math.floor(v / DOTS_V_COLS)
  const col = v % DOTS_V_COLS
  const boxes: number[] = []
  if (col > 0) boxes.push(row * DOTS_BOX_COLS + col - 1) // the square left
  if (col < DOTS_V_COLS - 1) boxes.push(row * DOTS_BOX_COLS + col) // the square right
  return boxes
}

// How many of a square's four sides are claimed.
export function sidesClaimed(state: DotsState, box: number): number {
  return linesOfBox(box).filter((line) => state.lines[line] !== 0).length
}

// True when `line` is unclaimed and on the board: the only legality rule.
export function isLineLegal(state: DotsState, line: number): boolean {
  return Number.isInteger(line) && line >= 0 && line < DOTS_LINES && state.lines[line] === 0
}

// Where a line sits, the way players read it: dot rows and gaps, 1-based.
export function describeLine(line: number): string {
  if (line < DOTS_H_LINES) {
    const row = Math.floor(line / DOTS_BOX_COLS) + 1
    const col = (line % DOTS_BOX_COLS) + 1
    return `horizontal line, row ${row}, gap ${col}`
  }
  const v = line - DOTS_H_LINES
  const row = Math.floor(v / DOTS_V_COLS) + 1
  const col = (v % DOTS_V_COLS) + 1
  return `vertical line, row ${row}, gap ${col}`
}

// A square's name the way the action line reads it: column A-E, row 1-5.
export function boxName(box: number): string {
  const row = Math.floor(box / DOTS_BOX_COLS)
  const col = box % DOTS_BOX_COLS
  return `${'ABCDE'[col]}${row + 1}`
}

// Boxes per player index.
export function dotsScores(state: DotsState): [number, number] {
  let one = 0
  let two = 0
  for (const box of state.boxes) {
    if (box === 1) one++
    else if (box === 2) two++
  }
  return [one, two]
}

// True when every square is claimed.
export function dotsBoardFull(state: DotsState): boolean {
  return state.boxes.every((box) => box !== 0)
}

// The side with more squares wins; an exact tie is a draw (null).
export function dotsWinner(state: DotsState): Player | null {
  const [one, two] = dotsScores(state)
  if (one === two) return null
  return one > two ? 0 : 1
}

export interface DotsMoveResult {
  state: DotsState
  // Whose turn it is next: the opponent, or the mover again after a capture.
  turn: Player
  // True when the line completed a square's fourth side.
  captured: boolean
  // True when the last square was just claimed.
  finished: boolean
}

// One move for the player to move: claim a line, take the square it completes
// (if any), and hand over the turn — unless the capture buys another move.
// Null when the line is not claimable.
export function applyDotsMove(state: DotsState, line: number): DotsMoveResult | null {
  if (!isLineLegal(state, line)) return null
  const mover = state.turn
  const value = (mover === 0 ? 1 : 2) as DotsValue
  const lines = state.lines.slice() as DotsValue[]
  lines[line] = value
  const boxes = state.boxes.slice() as DotsValue[]
  let captured = false
  for (const box of boxesOfLine(line)) {
    if (boxes[box] !== 0) continue
    const sides = linesOfBox(box).filter((l) => lines[l] !== 0).length
    if (sides === 4) {
      boxes[box] = value
      captured = true
    }
  }
  const next: DotsState = { lines, boxes, turn: mover }
  const finished = dotsBoardFull(next)
  return {
    state: next,
    turn: captured ? mover : other(mover),
    captured,
    finished,
  }
}

// Validates a state read from a shared row or a localStorage save: 60 line
// values, 25 box values, each 0, 1 or 2, and a valid turn. A malformed value
// means "no game" on the screen, never a crash — shared rows have outlived
// their columns before.
export function isDotsState(value: unknown): value is DotsState {
  if (!isRecord(value)) return false
  const values = (arr: unknown, length: number): boolean =>
    Array.isArray(arr) &&
    arr.length === length &&
    arr.every((v) => v === 0 || v === 1 || v === 2)
  return (
    values(value.lines, DOTS_LINES) &&
    values(value.boxes, DOTS_BOXES) &&
    (value.turn === 0 || value.turn === 1)
  )
}

export function isDotsLastMove(value: unknown): value is DotsLastMove {
  if (!isRecord(value)) return false
  return (
    (value.player === 0 || value.player === 1) &&
    Number.isInteger(value.line) &&
    typeof value.line === 'number' &&
    (value.line as number) >= 0 &&
    (value.line as number) < DOTS_LINES &&
    typeof value.captured === 'boolean'
  )
}
