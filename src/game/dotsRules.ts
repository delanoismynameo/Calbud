import { isRecord } from './localGame'

// Dots and Boxes rules, kept apart from the screen so they can be tested.
// The board is a square of size x size boxes (4, 5 or 7 a side) drawn between
// dots. Lines are numbered with the horizontal ones first, row by row, then
// the vertical ones: 2 * size * (size + 1) in all. A line or box is 0
// (unclaimed) or an owner: 1 for player 0, 2 for player 1. The number of
// boxes tells the size, so the state doesn't carry it.
//
// A move claims one unclaimed line. When it completes the fourth side of a
// square, the mover takes that square and moves again. The game is over when
// every square is claimed; the side with more squares wins, or with fewer in
// the "fewest" game, and equal squares are a draw (null).

export const DOTS_SIZES = [5, 4, 7] as const
export type DotsSize = (typeof DOTS_SIZES)[number]
export const DOTS_RULES = ['most', 'fewest'] as const
export type DotsRules = (typeof DOTS_RULES)[number]
export const DOTS_CHOICES = { size: DOTS_SIZES, rules: DOTS_RULES }

export const lineCount = (size: number): number => 2 * size * (size + 1)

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

export const emptyDotsState = (size: DotsSize = 5): DotsState => ({
  lines: Array(lineCount(size)).fill(0),
  boxes: Array(size * size).fill(0),
  turn: 0,
})

export const sizeOfDots = ({ boxes }: Pick<DotsState, 'boxes'>): DotsSize =>
  DOTS_SIZES.find((size) => size * size === boxes.length) ?? 5

// The horizontal line above square row `row` (the last row of dots included)
// at gap `col`.
export const horizontalLine = (row: number, col: number, size: number = 5): number => row * size + col

// The vertical line in square row `row` at dot column `col`.
export const verticalLine = (row: number, col: number, size: number = 5): number =>
  size * (size + 1) + row * (size + 1) + col

// The four lines around square `box` (row by row: box = row * size + col).
export function linesOfBox(box: number, size: number = 5): number[] {
  const row = Math.floor(box / size)
  const col = box % size
  return [
    horizontalLine(row, col, size),       // top
    horizontalLine(row + 1, col, size),   // bottom
    verticalLine(row, col, size),         // left
    verticalLine(row, col + 1, size),     // right
  ]
}

// A line's row and gap, and whether it is a horizontal one.
function placeOf(line: number, size: number): { flat: boolean; row: number; col: number } {
  const flat = line < size * (size + 1)
  const index = flat ? line : line - size * (size + 1)
  const across = flat ? size : size + 1
  return { flat, row: Math.floor(index / across), col: index % across }
}

// The squares touching a line: one on a board edge, two inside.
export function boxesOfLine(line: number, size: number = 5): number[] {
  const { flat, row, col } = placeOf(line, size)
  const box = row * size + col
  if (flat) return [...(row > 0 ? [box - size] : []), ...(row < size ? [box] : [])]
  return [...(col > 0 ? [box - 1] : []), ...(col < size ? [box] : [])]
}

// How many of a square's four sides are claimed.
export function sidesClaimed(state: DotsState, box: number): number {
  return linesOfBox(box, sizeOfDots(state)).filter((line) => state.lines[line] !== 0).length
}

// True when `line` is unclaimed and on the board: the only legality rule.
export function isLineLegal(state: DotsState, line: number): boolean {
  return state.lines[line] === 0
}

// Where a line sits, the way players read it: dot rows and gaps, 1-based.
export function describeLine(line: number, size: number = 5): string {
  const { flat, row, col } = placeOf(line, size)
  return `${flat ? 'horizontal' : 'vertical'} line, row ${row + 1}, gap ${col + 1}`
}

// A square's name the way the action line reads it: column A, B..., row 1, 2...
export function boxName(box: number, size: number = 5): string {
  return `${'ABCDEFG'[box % size]}${Math.floor(box / size) + 1}`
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

// The side with more squares wins, or with fewer in the "fewest" game; an
// exact tie is a draw (null).
export function dotsWinner(state: DotsState, rules: DotsRules = 'most'): Player | null {
  const [one, two] = dotsScores(state)
  if (one === two) return null
  return (one > two) === (rules === 'most') ? 0 : 1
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
  const size = sizeOfDots(state)
  const mover = state.turn
  const value = (mover === 0 ? 1 : 2) as DotsValue
  const lines = state.lines.slice() as DotsValue[]
  lines[line] = value
  const boxes = state.boxes.slice() as DotsValue[]
  let captured = false
  for (const box of boxesOfLine(line, size)) {
    if (boxes[box] !== 0) continue
    const sides = linesOfBox(box, size).filter((l) => lines[l] !== 0).length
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

// Validates a state read from a shared row or a localStorage save: a
// known size, each line and box 0, 1 or 2, and a valid turn. A malformed value
// means "no game" on the screen, never a crash — shared rows have outlived
// their columns before.
export function isDotsState(value: unknown): value is DotsState {
  if (!isRecord(value)) return false
  const values = (arr: unknown, length: number): boolean =>
    Array.isArray(arr) &&
    arr.length === length &&
    arr.every((v) => v === 0 || v === 1 || v === 2)
  return (
    DOTS_SIZES.some((size) => values(value.lines, lineCount(size)) && values(value.boxes, size * size)) &&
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
    (value.line as number) < lineCount(7) &&
    typeof value.captured === 'boolean'
  )
}
