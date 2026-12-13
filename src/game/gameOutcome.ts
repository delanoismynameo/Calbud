// Maps a finished game to the shared end-of-game screen. Connect Four and
// Mancala keep their own status words ('won'/'timeout'/'finished'...), so
// each screen passes the three small facts the screen needs: whether the
// game ended, who won (null on a draw), and which side "I" am.

export type GameOutcome = 'win' | 'loss' | 'draw'

// The detail line both end screens share: the series tally with each name
// beside their own number, so Connect Four and Mancala always show the same
// thing on the card.
export function tallyLine(meName: string, myWins: number, theirWins: number, rivalName: string): string {
  return `${meName} ${myWins} – ${theirWins} ${rivalName}`
}

// null while the game is still playing; otherwise the outcome for this player.
export function gameOutcome(
  ended: boolean,
  winner: number | null,
  myPlayer: number,
): GameOutcome | null {
  if (!ended) return null
  if (winner === null) return 'draw'
  return winner === myPlayer ? 'win' : 'loss'
}