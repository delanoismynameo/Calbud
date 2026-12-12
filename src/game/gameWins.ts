// The mini games hub: every game keeps its own win tallies on its shared row
// (wins_one for player_one, wins_two for the other). This helper adds them
// up per person so the Us page can show one combined score.

export interface GameWins {
  player_one: string
  wins_one: number
  wins_two: number
}

// [myWins, partnerWins] across every game, counting a game only when both
// players are known (player_one is one of the two ids).
export function combinedWins(
  games: (GameWins | null | undefined)[],
  myId: string | null | undefined,
  partnerId: string | null | undefined,
): [number, number] | null {
  if (!myId || !partnerId) return null
  let mine = 0
  let theirs = 0
  let counted = 0
  for (const game of games) {
    if (!game) continue
    counted++
    if (game.player_one === myId) {
      mine += game.wins_one
      theirs += game.wins_two
    } else if (game.player_one === partnerId) {
      mine += game.wins_two
      theirs += game.wins_one
    }
  }
  return counted > 0 ? [mine, theirs] : null
}