// The computer opponent for Reversi, at two levels. "Chill" takes the move
// that flips the most discs, favouring a corner when the biggest flips tie,
// and picking at random among the rest so games are not identical. "Savy"
// weighs each move's position as well as its flips: corners are gold, the
// squares diagonally beside them (X) and the ones beside them (C) are traps
// that hand the corner away, and edges are a little better than the middle.
// Kept apart from the screen so it can be tested.

import { flipsForMove, legalMoves, type Player, type ReversiBoard } from './reversiRules'
import type { Difficulty } from './difficulty'

const COLS = 8

const CORNERS = new Set([0, 7, 56, 63])
// The squares diagonally next to a corner: playing there tends to gift the
// corner to the opponent.
const X_SQUARES = new Set([9, 14, 49, 54]) // r1c1, r1c6, r6c1, r6c6
// The squares orthogonally next to a corner: also risky, but less so.
const C_SQUARES = new Set([1, 8, 6, 15, 48, 57, 55, 62])

const isEdge = (cell: number): boolean => {
  const row = Math.floor(cell / COLS)
  const col = cell % COLS
  return row === 0 || row === 7 || col === 0 || col === 7
}

// The positional worth of playing at `cell`: a big prize for a corner, a
// penalty for the squares that feed one, a small bonus for an edge.
function positionWeight(cell: number): number {
  if (CORNERS.has(cell)) return 100
  if (X_SQUARES.has(cell)) return -15
  if (C_SQUARES.has(cell)) return -7
  if (isEdge(cell)) return 3
  return 0
}

// Picks at random among `candidates`; kept separate so the tie-break reads
// like the other games' computer picks.
function pickRandom(candidates: number[]): number {
  return candidates[Math.floor(Math.random() * candidates.length)] ?? candidates[0]
}

// The cell the computer plays, or null when it has no legal move.
export function computerReversiMove(
  board: ReversiBoard,
  player: Player,
  difficulty: Difficulty = 'chill',
): number | null {
  const options = legalMoves(board, player)
  if (options.length === 0) return null
  if (difficulty === 'savy') {
    // Score every move by flips plus its positional weight; the best score
    // wins, ties broken at random.
    let best = Number.NEGATIVE_INFINITY
    let bestCells: number[] = []
    for (const cell of options) {
      const score = flipsForMove(board, player, cell).length + positionWeight(cell)
      if (score > best) {
        best = score
        bestCells = [cell]
      } else if (score === best) {
        bestCells.push(cell)
      }
    }
    return pickRandom(bestCells)
  }
  // Chill: the most flips; corners first when the flips tie; random among
  // the rest.
  let mostFlips = 0
  for (const cell of options) {
    mostFlips = Math.max(mostFlips, flipsForMove(board, player, cell).length)
  }
  const top = options.filter((cell) => flipsForMove(board, player, cell).length === mostFlips)
  const corners = top.filter((cell) => CORNERS.has(cell))
  return pickRandom(corners.length > 0 ? corners : top)
}