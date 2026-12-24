import { joinChain, legalEnds, type DominoesEnd, type DominoesSet, type Tile } from './dominoesRules'
import type { Difficulty } from './difficulty'

// The computer opponent for Dominoes. It only gets its own hand and the
// table, so it can't peek at yours. "Chill" plays any tile that fits. "Savy"
// sheds heavy tiles and doubles, keeps ends its own hand can still match, and
// leaves you the numbers with the fewest tiles still unseen.

export interface DominoesMove {
  tileIndex: number
  end: DominoesEnd
}

export function computerDominoesMove(
  hand: Tile[],
  chain: Tile[],
  difficulty: Difficulty = 'chill',
  random: () => number = Math.random,
  set: DominoesSet = 6,
): DominoesMove | null {
  const moves = hand.flatMap((tile, tileIndex) => legalEnds(chain, tile).map((end): DominoesMove => ({ tileIndex, end })))
  if (moves.length === 0) return null
  const pick = (from: DominoesMove[]) => from[Math.min(from.length - 1, Math.floor(random() * from.length))]
  if (difficulty === 'chill') return pick(moves)

  const score = ({ tileIndex, end }: DominoesMove): number => {
    const [a, b] = hand[tileIndex]
    const next = joinChain(chain, hand[tileIndex], end) ?? chain
    const ends = [next[0][0], next[next.length - 1][1]]
    const fits = (tile: Tile) => ends.includes(tile[0]) || ends.includes(tile[1])
    const mine = hand.filter((tile, i) => i !== tileIndex && fits(tile)).length
    // Each number is on one tile more than the set's highest number, and one
    // tile carries both ends.
    const onEnds = ends[0] === ends[1] ? set + 1 : 2 * set + 1
    const unseen = onEnds - mine - next.filter(fits).length
    return (a + b) / 3 + (a === b ? 2 : 0) + mine * 2 - unseen
  }
  const scores = moves.map(score)
  const best = Math.max(...scores)
  return pick(moves.filter((_, i) => scores[i] === best))
}
