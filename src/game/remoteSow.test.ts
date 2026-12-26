import { describe, expect, test } from 'vitest'
import { applyMancalaMove, emptyMancalaBoard, type LastMove, type MancalaBoard, type MancalaStatus, type Player } from './mancalaRules'
import type { MancalaGame } from './mancalaApi'
import { emptyTracker, ingest, moveMatchesBase, replayLanded, type ReplayTracker } from './remoteSow'

// A waiting screen (player 0, Alice) watching Bob (player 1) play. The board
// below is the one staged in the repro: Bob sows pit 12 into his own store
// (an extra turn), then sows pit 7 while the extra turn is still running.
const board0: MancalaBoard = [2, 1, 3, 1, 2, 1, 6, 1, 1, 1, 1, 1, 1, 1]
const out1 = applyMancalaMove([...board0], 12, 1)!
const out2 = applyMancalaMove([...out1.board], 7, 1)!

function row(
  board: MancalaBoard,
  lastMove: LastMove | null,
  updatedAt: string,
  turn: Player,
  status: MancalaStatus,
  winner: Player | null,
): MancalaGame {
  return {
    household_id: 'h',
    player_one: 'a',
    board,
    started_by: 1,
    turn,
    status,
    winner,
    wins_one: 0,
    wins_two: 0,
    last_move: lastMove,
    timer: null,
    updated_at: updatedAt,
  }
}

const row0 = row(board0, null, 't0', 1, 'playing', null)
const row1 = row(out1.board, { pit: 12, player: 1 }, 't1', out1.nextTurn, out1.status, out1.winner)
const row2 = row(out2.board, { pit: 7, player: 1 }, 't2', out2.nextTurn, out2.status, out2.winner)

// The screen's loop, the way Mancala.tsx runs it: ingest a row; a replay is
// flown and then landed (replayLanded) before the next row arrives.
function screen(tracker: ReplayTracker, game: MancalaGame, replayRunning: boolean) {
  const { tracker: next, step } = ingest(tracker, game, 0, replayRunning, true)
  return { tracker: next, step }
}

describe('remote sow replay', () => {
  test('an answer that arrives while your own seeds fly replays from the board you left', () => {
    // Your move is saved on tap, so the partner may answer before it lands.
    const mine = applyMancalaMove(emptyMancalaBoard(), 0, 0)!
    const theirs = applyMancalaMove(mine.board, 7, 1)!
    const before: ReplayTracker = { ...emptyTracker(), caughtUp: row(emptyMancalaBoard(), null, 'a0', 0, 'playing', null), seenAt: 'a0' }
    const own = row(mine.board, { pit: 0, player: 0 }, 'a1', mine.nextTurn, 'playing', null)
    const answer = row(theirs.board, { pit: 7, player: 1 }, 'a2', theirs.nextTurn, 'playing', null)
    // Skipping your own row would lose the animation.
    expect(screen(before, answer, false).step.kind).toBe('show')
    const step = screen(screen(before, own, false).tracker, answer, false).step
    expect(step).toMatchObject({ kind: 'replay', base: { updated_at: 'a1' }, pit: 7 })
  })

  test('consecutive opponent moves each replay on the board right before them', () => {
    // The user's report: Bob takes multiple turns; the waiting screen shows
    // the animation but the board resets weirdly, because the second move
    // replays on a stale board.
    let tracker: ReplayTracker = { ...emptyTracker(), caughtUp: row0, seenAt: 't0' }

    const first = screen(tracker, row1, false)
    expect(first.step.kind).toBe('replay')
    if (first.step.kind !== 'replay') return
    expect(first.step.base).toBe(row0)
    tracker = first.tracker

    // The first replay's animation lands; the screen catches up to row1.
    const landed = replayLanded(tracker, row1)
    tracker = landed.tracker

    // Bob's second move (the extra turn) arrives. It was sown on row1's
    // board, so it must replay on row1 — never on row0.
    const second = screen(tracker, row2, false)
    expect(second.step.kind).toBe('replay')
    if (second.step.kind !== 'replay') return
    expect(second.step.base).toBe(row1)
    expect(second.step.base.board).toEqual(out1.board)
  })

  test('a move arriving mid-replay replays once the first one lands', () => {
    let tracker: ReplayTracker = { ...emptyTracker(), caughtUp: row0, seenAt: 't0' }

    const first = screen(tracker, row1, false)
    expect(first.step.kind).toBe('replay')
    tracker = first.tracker

    // Row2 arrives while row1's seeds are still flying.
    const mid = screen(tracker, row2, true)
    expect(mid.step.kind).toBe('queued')
    tracker = mid.tracker

    // Row1's animation lands: the queued move is handed back, sown on the
    // board row1 produced.
    const landed = replayLanded(tracker, row1)
    expect(landed.next).not.toBeNull()
    if (!landed.next) return
    expect(landed.next.base).toBe(row1)
    expect(landed.next.game).toBe(row2)
    expect(landed.next.pit).toBe(7)
    expect(landed.next.player).toBe(1)
  })

  test('a row whose move does not land on the caught-up board is shown, not replayed', () => {
    // The device missed row1 between fetches: row2's recorded move (pit 7)
    // does not reproduce board2 from board0, so there is no honest board to
    // fly the seeds on. Show the row instead of animating on a wrong board.
    const tracker: ReplayTracker = { ...emptyTracker(), caughtUp: row0, seenAt: 't0' }
    const { step } = screen(tracker, row2, false)
    expect(step.kind).toBe('show')
  })

  test('a row that is not an opponent move shows at once and clears the queue', () => {
    let tracker: ReplayTracker = { ...emptyTracker(), caughtUp: row0, seenAt: 't0' }
    const mid = screen(tracker, row2, true)
    expect(mid.step.kind).toBe('queued')
    tracker = mid.tracker

    // A reset (last_move null) lands mid-replay: nothing to replay, the
    // queue is dropped and the new board is caught up to.
    const reset = row(board0, null, 't3', 0, 'playing', null)
    const shown = screen(tracker, reset, true)
    expect(shown.step.kind).toBe('show')
    expect(shown.tracker.caughtUp).toBe(reset)
    expect(shown.tracker.queued).toBeNull()
  })

  test('reduced motion shows the row instead of replaying it', () => {
    const tracker: ReplayTracker = { ...emptyTracker(), caughtUp: row0, seenAt: 't0' }
    const { tracker: next, step } = ingest(tracker, row1, 0, false, false)
    expect(step.kind).toBe('show')
    expect(next.caughtUp).toBe(row1)
  })
})

describe('zigzag rows', () => {
  test('moveMatchesBase replays a zigzag move on the zigzag layout', () => {
    const start = emptyMancalaBoard('zigzag')
    const base = { ...row(start, null, 't0', 0, 'playing', null), board_size: 'zigzag' as const }
    const out = applyMancalaMove(start, 2, 0, 'zigzag')!
    const game = {
      ...row(out.board, { pit: 2, player: 0 }, 't1', out.nextTurn, out.status, out.winner),
      board_size: 'zigzag' as const,
    }
    expect(moveMatchesBase(base, game)).toBe(true)
    // The slot count alone identifies the layout: a 28-slot row read without
    // board_size still replays as a zigzag sow, so the match holds.
    expect(moveMatchesBase({ ...base, board_size: null }, { ...game, board_size: null })).toBe(true)
    // A row whose board does not derive from the base (one seed added) does
    // not match, so the screen shows it without animating.
    const tampered = { ...game, board: out.board.map((n, i) => (i === 5 ? n + 1 : n)) }
    expect(moveMatchesBase(base, tampered)).toBe(false)
  })
})