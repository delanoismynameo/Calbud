// The computer opponent for Connect Four, at two levels. "Chill" takes a win
// when it can, blocks the human's win when it must, and otherwise plays near
// the middle. "Savy" adds one more move of thought: never hand the human an
// immediate win when another column is safe, and prefer a drop that grows
// its own line. Kept apart from the screen so it can be tested.

import { applyMove, DEFAULT_WIN_LENGTH, dimsFor, other, type Board, type Player } from './connect4'
import type { Difficulty } from './difficulty'

// The columns that can still take a disc, closest to the middle first.
export function playableColumns(board: Board): number[] {
  const { rows, cols } = dimsFor(board)
  const center = (cols - 1) / 2
  return Array.from({ length: cols }, (_, col) => col)
    .filter((col) => {
      for (let r = rows - 1; r >= 0; r--) {
        if (board[r * cols + col] === null) return true
      }
      return false
    })
    .sort((a, b) => Math.abs(a - center) - Math.abs(b - center))
}

// A column where `player` would win right away (winLength in a row), or null
// when none exists.
function winningColumn(board: Board, player: Player, winLength: number): number | null {
  for (const col of playableColumns(board)) {
    const outcome = applyMove(board, col, player, winLength)
    if (outcome?.status === 'won') return col
  }
  return null
}

// The longest run of `board[index]`'s player through that cell (1 when the
// cell is empty or alone): used by the savy pick to spot a grown line.
function runLength(board: Board, index: number): number {
  const { rows, cols } = dimsFor(board)
  const player = board[index]
  if (player === null) return 0
  const row = Math.floor(index / cols)
  const col = index % cols
  let best = 1
  for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) {
    let count = 1
    for (const sign of [1, -1]) {
      let r = row + dr * sign
      let c = col + dc * sign
      while (r >= 0 && r < rows && c >= 0 && c < cols && board[r * cols + c] === player) {
        count += 1
        r += dr * sign
        c += dc * sign
      }
    }
    best = Math.max(best, count)
  }
  return best
}

// Where a drop in `col` would land, or -1 when the column is full.
function landingRow(board: Board, col: number): number {
  const { rows, cols } = dimsFor(board)
  for (let r = rows - 1; r >= 0; r--) {
    if (board[r * cols + col] === null) return r
  }
  return -1
}

// Savy: prefer a drop that grows the computer's own line to 3 or more — a
// threat the human must answer — over the neutral middle pick; among the
// growth columns (or all of them when none grow), the middle wins ties with
// a random pick, like the chill choice. (A drop can never create a NEW
// immediate human win — filling a cell only removes options — so there is no
// "unsafe column" to filter out here.)
function savyColumn(board: Board, computer: Player, options: number[], winLength: number): number {
  const { cols } = dimsFor(board)
  // A grown line worth threatening: 3 for the classic game, but one short of
  // the win length when that is smaller (a run of 2 already threatens a
  // 3-in-a-row game).
  const threat = Math.min(3, winLength - 1)
  const growing = options.filter((col) => {
    const row = landingRow(board, col)
    const outcome = applyMove(board, col, computer, winLength)
    return outcome !== null && row >= 0 && runLength(outcome.board, row * cols + col) >= threat
  })
  const candidates = growing.length > 0 ? growing : options
  const center = (cols - 1) / 2
  const nearest = Math.min(...candidates.map((col) => Math.abs(col - center)))
  const near = candidates.filter((col) => Math.abs(col - center) <= nearest + 1)
  return near[Math.floor(Math.random() * near.length)] ?? candidates[0]
}

// The column the computer drops in, or null when the board is full.
// winLength is how many in a row win; it defaults to the classic 4.
export function computerColumn(
  board: Board,
  computer: Player,
  difficulty: Difficulty = 'chill',
  winLength: number = DEFAULT_WIN_LENGTH,
): number | null {
  const options = playableColumns(board)
  if (options.length === 0) return null
  // 1. Take the win.
  const win = winningColumn(board, computer, winLength)
  if (win !== null) return win
  // 2. Block the human's immediate win.
  const block = winningColumn(board, other(computer), winLength)
  if (block !== null) return block
  if (difficulty === 'savy') return savyColumn(board, computer, options, winLength)
  // 3. Otherwise drop somewhere near the middle: a random pick among the
  //    most central free columns, so games are not identical every time.
  const center = (dimsFor(board).cols - 1) / 2
  const nearest = Math.min(...options.map((col) => Math.abs(col - center)))
  const near = options.filter((col) => Math.abs(col - center) <= nearest + 1)
  return near[Math.floor(Math.random() * near.length)] ?? options[0]
}