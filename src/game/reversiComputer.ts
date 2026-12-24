// The computer opponent for Reversi, at two levels. "Chill" takes the move
// that flips the most discs, favouring a corner when the biggest flips tie,
// and picking at random among the rest so games are not identical. "Savy"
// weighs each move's position as well as its flips: corners are gold, the
// squares diagonally beside them (X) and the ones beside them (C) are traps
// that hand the corner away, and edges are a little better than the middle.
// Kept apart from the screen so it can be tested.

import { flipsForMove, legalMoves, sizeOfReversi, type Player, type ReversiBoard, type ReversiRules } from './reversiRules'
import type { Difficulty } from './difficulty'

// The positional worth of playing at `cell`: a big prize for a corner, a
// penalty for the squares that feed one (worst diagonally beside it), a small
// bonus for an edge.
function positionWeight(cell: number, size: number): number {
  // Steps to the nearest side edge and to the nearest top or bottom edge.
  const across = Math.min(cell % size, size - 1 - (cell % size))
  const down = Math.min(Math.floor(cell / size), size - 1 - Math.floor(cell / size))
  if (across + down === 0) return 100
  if (across === 1 && down === 1) return -15
  if (across + down === 1) return -7
  return across === 0 || down === 0 ? 3 : 0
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
  rules: ReversiRules = 'most',
): number | null {
  const options = legalMoves(board, player)
  if (options.length === 0) return null
  const size = sizeOfReversi(board)
  if (rules === 'fewest') {
    // Everything turns around: flip little, and leave corners to the rival,
    // because a disc there can never be flipped away again.
    const cost = options.map((cell) =>
      flipsForMove(board, player, cell).length + (difficulty === 'savy' ? positionWeight(cell, size) : 0))
    const least = Math.min(...cost)
    return pickRandom(options.filter((_, i) => cost[i] === least))
  }
  if (difficulty === 'savy') {
    // Score every move by flips plus its positional weight; the best score
    // wins, ties broken at random.
    let best = Number.NEGATIVE_INFINITY
    let bestCells: number[] = []
    for (const cell of options) {
      const score = flipsForMove(board, player, cell).length + positionWeight(cell, size)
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
  const corners = top.filter((cell) => positionWeight(cell, size) === 100)
  return pickRandom(corners.length > 0 ? corners : top)
}
