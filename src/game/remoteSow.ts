// The waiting screen's bookkeeping for replaying the opponent's sow animation
// (the remote-sow feature), kept apart from the screen so it can be tested.
// The screen holds the pre-move board while the seeds fly, then swaps in the
// new one. Two rules keep that honest, learned from the multi-turn repro:
//  - a replay only starts on a board VERIFIED to be the one the move was sown
//    on: the caught-up board plus the recorded move must reproduce the
//    incoming row exactly. A row that does not match means rows were missed
//    between fetches, and the screen shows it without animation instead of
//    flying seeds on a board the move never touched;
//  - a move that arrives while a replay is running is remembered and replayed
//    once the current one lands, so Bob's extra turn animates instead of
//    snapping the board. The tracker also advances caughtUp to every landed
//    board, so the next move never replays on a stale one.

import type { MancalaGame } from './mancalaApi'
import { applyMancalaMove, needsRemoteSowAnimation, sizeOfGameRow, type Player } from './mancalaRules'

export interface QueuedMove {
  game: MancalaGame
  pit: number
  player: Player
}

// A replay handed back to the screen: fly `pit` on `base`'s board, then show
// `game` once the last seed lands.
export interface QueuedReplay extends QueuedMove {
  base: MancalaGame
}

export interface ReplayTracker {
  // The updated_at of the last shared row this device processed.
  seenAt: string | null
  // The last row the screen caught up to. Its board is the pre-move board
  // for the next opponent move.
  caughtUp: MancalaGame | null
  // An opponent move that arrived while a replay was running.
  queued: QueuedMove | null
}

export function emptyTracker(): ReplayTracker {
  return { seenAt: null, caughtUp: null, queued: null }
}

export type ReplayStep =
  // Show the row at once, no animation.
  | { kind: 'show' }
  // Fly the move's seeds on base's board, then show game.
  | { kind: 'replay'; base: MancalaGame; game: MancalaGame; pit: number; player: Player }
  // The opponent moved again while a replay was running: the screen deals
  // with this row when the current replay lands.
  | { kind: 'queued' }

// True when applying `game`'s recorded move to `base`'s board reproduces
// `game` exactly: no rows were missed between the two, so `base` really is
// the board the move was sown on.
export function moveMatchesBase(base: MancalaGame, game: MancalaGame): boolean {
  const lm = game.last_move
  if (!lm) return false
  const outcome = applyMancalaMove(base.board, lm.pit, lm.player, sizeOfGameRow(base.board, base.board_size))
  if (!outcome) return false
  return (
    outcome.board.length === game.board.length &&
    outcome.board.every((n, i) => n === game.board[i]) &&
    outcome.nextTurn === game.turn &&
    outcome.status === game.status &&
    outcome.winner === game.winner
  )
}

// What one incoming shared row means for the screen, given what it has shown
// so far. `replayRunning` says whether seeds are still flying; `canAnimate`
// is false under prefers-reduced-motion.
export function ingest(
  tracker: ReplayTracker,
  game: MancalaGame,
  myPlayer: Player,
  replayRunning: boolean,
  canAnimate: boolean,
): { tracker: ReplayTracker; step: ReplayStep } {
  const lm = game.last_move ?? null
  const pending = needsRemoteSowAnimation(lm, myPlayer, tracker.seenAt, game.updated_at, game.status)
  if (!pending || lm === null) {
    // Own move, a reset, or a row with nothing to replay: show it at once.
    return { tracker: { seenAt: game.updated_at, caughtUp: game, queued: null }, step: { kind: 'show' } }
  }
  if (replayRunning) {
    // The opponent moved again while seeds were flying (an extra turn from
    // their own store): remember the latest move. replayLanded hands it back
    // when the current replay lands, so it animates instead of snapping.
    return {
      tracker: { ...tracker, seenAt: game.updated_at, caughtUp: game, queued: { game, pit: lm.pit, player: lm.player } },
      step: { kind: 'queued' },
    }
  }
  const base = tracker.caughtUp
  if (!base || !lm || !canAnimate || !moveMatchesBase(base, game)) {
    // No known pre-move board, reduced motion, or rows were missed between
    // fetches: there is no honest board to fly on, so show the row.
    return { tracker: { seenAt: game.updated_at, caughtUp: game, queued: null }, step: { kind: 'show' } }
  }
  return {
    tracker: { seenAt: game.updated_at, caughtUp: base, queued: null },
    step: { kind: 'replay', base, game, pit: lm.pit, player: lm.player },
  }
}

// The screen calls this when a replay's animation finishes. Catches up to
// the landed board and hands back a queued move to replay next — but only
// when that move was really sown on the landed board.
export function replayLanded(
  tracker: ReplayTracker,
  landed: MancalaGame,
): { tracker: ReplayTracker; next: QueuedReplay | null } {
  const q = tracker.queued
  if (q && tracker.seenAt === q.game.updated_at) {
    if (moveMatchesBase(landed, q.game)) {
      return {
        tracker: { seenAt: tracker.seenAt, caughtUp: landed, queued: null },
        next: { base: landed, game: q.game, pit: q.pit, player: q.player },
      }
    }
    // The queued move was sown on a board this device never saw: show it.
    return { tracker: { seenAt: tracker.seenAt, caughtUp: q.game, queued: null }, next: null }
  }
  if (tracker.seenAt === landed.updated_at) {
    // Nothing newer arrived mid-flight: this board is what the screen shows.
    return { tracker: { ...tracker, caughtUp: landed }, next: null }
  }
  // A newer row landed mid-flight and already took over the screen.
  return { tracker, next: null }
}