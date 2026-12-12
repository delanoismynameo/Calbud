// The computer opponent for Mancala (Kalah), under the same rules the app
// plays: no captures, and a last seed landing in your own store buys another
// turn. Kept apart from the screen so it can be tested.

import { applyMancalaMove, pitsOf, type MancalaBoard, type Player } from './mancalaRules'

// The pit the computer sows, or null when it has no seeds left.
export function computerPit(board: MancalaBoard, computer: Player): number | null {
  const options = pitsOf(computer).filter((pit) => board[pit] > 0)
  if (options.length === 0) return null
  // A move whose last seed lands in your own store buys another turn: take
  // every one of those, the biggest pile first.
  const extraTurn = options.filter((pit) => {
    const outcome = applyMancalaMove(board, pit, computer)
    return outcome !== null && outcome.status === 'playing' && outcome.nextTurn === computer
  })
  if (extraTurn.length > 0) {
    return extraTurn.sort((a, b) => board[b] - board[a])[0]
  }
  // Otherwise pick a random pit on your side.
  return options[Math.floor(Math.random() * options.length)] ?? options[0]
}