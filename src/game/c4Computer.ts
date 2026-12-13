// The computer opponent for Connect Four, at two levels. "Chill" takes a win
// when it can, blocks the human's win when it must, and otherwise plays near
// the middle. "Savy" adds one more move of thought: never hand the human an
// immediate win when another column is safe, and prefer a drop that grows
// its own line. Kept apart from the screen so it can be tested.

import { applyMove, dimsFor, other, type Board, type Player } from './connect4'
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

// A column where `player` would win right away, or null when none exists.
function winningColumn(board: Board, player: Player): number | null {
  for (const col of playableColumns(board)) {
    const outcome = applyMove(board, col, player)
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
function savyColumn(board: Board, computer: Player, options: number[]): number {
  const { cols } = dimsFor(board)
  const growing = options.filter((col) => {
    const row = landingRow(board, col)
    const outcome = applyMove(board, col, computer)
    return outcome !== null && row >= 0 && runLength(outcome.board, row * cols + col) >= 3
  })
  const candidates = growing.length > 0 ? growing : options
  const center = (cols - 1) / 2
  const nearest = Math.min(...candidates.map((col) => Math.abs(col - center)))
  const near = candidates.filter((col) => Math.abs(col - center) <= nearest + 1)
  return near[Math.floor(Math.random() * near.length)] ?? candidates[0]
}

// The column the computer drops in, or null when the board is full.
export function computerColumn(board: Board, computer: Player, difficulty: Difficulty = 'chill'): number | null {
  const options = playableColumns(board)
  if (options.length === 0) return null
  // 1. Take the win.
  const win = winningColumn(board, computer)
  if (win !== null) return win
  // 2. Block the human's immediate win.
  const block = winningColumn(board, other(computer))
  if (block !== null) return block
  if (difficulty === 'savy') return savyColumn(board, computer, options)
  // 3. Otherwise drop somewhere near the middle: a random pick among the
  //    most central free columns, so games are not identical every time.
  const center = (dimsFor(board).cols - 1) / 2
  const nearest = Math.min(...options.map((col) => Math.abs(col - center)))
  const near = options.filter((col) => Math.abs(col - center) <= nearest + 1)
  return near[Math.floor(Math.random() * near.length)] ?? options[0]
}