// The computer opponent for Mancala (Kalah), under the same rules the app
// plays: no captures, and a last seed landing in your own store buys another
// turn. Two levels: "chill" takes extra-turn moves biggest-first and
// otherwise plays randomly; "savy" scores every sow one move further —
// seeds into your own store count for you, seeds into theirs for them, an
// extra turn is a bonus, and a game-ending move is scored by the final
// margin. Kept apart from the screen so it can be tested.

import { applyMancalaMove, other, pitsOf, storeSlotsOf, type MancalaBoard, type MancalaStatus, type Player } from './mancalaRules'
import type { BoardSize } from './boardSize'
import type { Difficulty } from './difficulty'

// The seeds in a player's store: the single store on the classic boards, the
// sum of the two mid-column slots on the zigzag boards.
function storeTotal(board: MancalaBoard, player: Player, size?: BoardSize): number {
  return storeSlotsOf(board, player, size).reduce((sum, i) => sum + board[i], 0)
}

// Savy: the score of one sow from the computer's point of view.
function savyScore(board: MancalaBoard, outcomeBoard: number[], computer: Player, extraTurn: boolean, status: MancalaStatus, winner: Player | null, size?: BoardSize): number {
  const mine = storeTotal(outcomeBoard, computer, size) - storeTotal(board, computer, size)
  const theirs = storeTotal(outcomeBoard, other(computer), size) - storeTotal(board, other(computer), size)
  let score = mine - theirs
  if (extraTurn) score += 2
  if (status === 'finished') {
    // Ending the game wins or loses it outright; weigh that above any seeds.
    score += winner === computer ? 100 : winner === null ? 0 : -100
  }
  return score
}

// The pit the computer sows, or null when it has no seeds left. Zigzag games
// pass their size so the computer reads the right sections.
export function computerPit(board: MancalaBoard, computer: Player, difficulty: Difficulty = 'chill', size?: BoardSize): number | null {
  const options = pitsOf(board, computer, size).filter((pit) => board[pit] > 0)
  if (options.length === 0) return null
  if (difficulty === 'savy') {
    // Score every sow, then pick randomly among the best so games are not
    // identical every time.
    let best: number[] = []
    let bestScore = -Infinity
    for (const pit of options) {
      const outcome = applyMancalaMove(board, pit, computer, size)
      if (!outcome) continue
      const score = savyScore(board, outcome.board, computer, outcome.nextTurn === computer, outcome.status, outcome.winner, size)
      if (score > bestScore) {
        bestScore = score
        best = [pit]
      } else if (score === bestScore) {
        best.push(pit)
      }
    }
    return best[Math.floor(Math.random() * best.length)] ?? options[0]
  }
  // A move whose last seed lands in your own store buys another turn: take
  // every one of those, the biggest pile first.
  const extraTurn = options.filter((pit) => {
    const outcome = applyMancalaMove(board, pit, computer, size)
    return outcome !== null && outcome.status === 'playing' && outcome.nextTurn === computer
  })
  if (extraTurn.length > 0) {
    return extraTurn.sort((a, b) => board[b] - board[a])[0]
  }
  // Otherwise pick a random pit on your side.
  return options[Math.floor(Math.random() * options.length)] ?? options[0]
}