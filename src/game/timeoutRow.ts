import type { GameTimer } from './connect4'

// A clock that hits zero ends the game: the side to move loses on time and
// the other player wins. Both phones notice the timeout and both may record
// it. saveGameRow's updated_at check makes the win count exactly once: the
// first phone's save lands, the second phone's save is refused, and its
// screen loads the counted row without an error (useGameSave's persistQuiet).

// The shape every timed shared row has: Connect Four and Mancala rows both
// carry these fields, so one function finishes either game.
export interface TimedGameRow {
  turn: number
  status: string
  winner: number | null
  wins_one: number
  wins_two: number
  timer: GameTimer | null
  updated_at: string
}

// The finished row for a timeout at `now`: status 'timeout', the winner is
// the player who was not to move, that player's win count goes up, the
// loser's clock stands at 0, and timer.last and updated_at are set to `now`.
// The row `game` is not touched; everything else on it is kept.
export function timeoutRow<T extends TimedGameRow>(game: T, now: string): T {
  const loser = game.turn
  const winner = loser === 0 ? 1 : 0
  const times: [number, number] = [game.timer?.times[0] ?? 0, game.timer?.times[1] ?? 0]
  times[loser] = 0
  return Object.assign({}, game, {
    status: 'timeout',
    winner,
    wins_one: game.wins_one + (winner === 0 ? 1 : 0),
    wins_two: game.wins_two + (winner === 1 ? 1 : 0),
    timer: game.timer === null ? null : { ...game.timer, times, last: now },
    updated_at: now,
  })
}