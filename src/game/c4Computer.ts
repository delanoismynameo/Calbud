// The computer opponent for Connect Four: take a win when it can, block the
// human's win when it must, otherwise play near the middle. Kept apart from
// the screen so it can be tested.

import { applyMove, COLS, ROWS, other, type Board, type Player } from './connect4'

// The columns that can still take a disc, closest to the middle first.
export function playableColumns(board: Board): number[] {
  const center = (COLS - 1) / 2
  return Array.from({ length: COLS }, (_, col) => col)
    .filter((col) => {
      for (let r = ROWS - 1; r >= 0; r--) {
        if (board[r * COLS + col] === null) return true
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

// The column the computer drops in, or null when the board is full.
export function computerColumn(board: Board, computer: Player): number | null {
  const options = playableColumns(board)
  if (options.length === 0) return null
  // 1. Take the win.
  const win = winningColumn(board, computer)
  if (win !== null) return win
  // 2. Block the human's immediate win.
  const block = winningColumn(board, other(computer))
  if (block !== null) return block
  // 3. Otherwise drop somewhere near the middle: a random pick among the
  //    most central free columns, so games are not identical every time.
  const center = (COLS - 1) / 2
  const nearest = Math.min(...options.map((col) => Math.abs(col - center)))
  const near = options.filter((col) => Math.abs(col - center) <= nearest + 1)
  return near[Math.floor(Math.random() * near.length)] ?? options[0]
}