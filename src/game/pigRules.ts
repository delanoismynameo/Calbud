import { isRecord } from './localGame'

// Pig: the push-your-luck dice game, kept apart from the screen so it can be
// tested. On a turn the mover rolls again and again: every roll but a 1 adds
// its value to the turn total, a 1 busts the turn and loses it, and "hold"
// banks the turn total into the mover's score. The first player to reach
// PIG_TARGET points — banked plus the turn total, the moment a roll or a hold
// gets there — wins. There are no draws: scores only ever grow.

export const PIG_TARGET = 100

export type Player = 0 | 1

export const other = (player: Player): Player => (player === 0 ? 1 : 0)

// The whole game state a shared row carries: both banked scores, the points
// rolled this turn but not banked yet, and whose turn it is.
export interface PigState {
  scores: [number, number]
  turnTotal: number
  turn: Player
}

export type PigStatus = 'playing' | 'finished'

// The last action on the row, so the waiting phone can say what just
// happened: a die value (a 1 busts) or a hold with its banked points.
export interface PigLastAction {
  player: Player
  // The die value of a roll; null when the action was a hold.
  value: number | null
  // True when the roll was a 1.
  busted: boolean
  // Points banked when the action was a hold; null otherwise.
  banked: number | null
}

export const emptyPigState = (): PigState => ({ scores: [0, 0], turnTotal: 0, turn: 0 })

export function isDieValue(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6
}

// One fair die. The random source is injectable so tests stay deterministic;
// the clamp keeps a stub that returns exactly 1 inside 1..6.
export function rollDie(random: () => number = Math.random): number {
  return Math.min(6, Math.floor(random() * 6) + 1)
}

export interface PigRollResult {
  state: PigState
  // The player who just reached the target with this roll, or null.
  winner: Player | null
  busted: boolean
}

// One die roll for the player to move. A 1 busts the turn: the turn total is
// lost and the turn passes. Otherwise the value joins the turn total, and the
// moment the mover's banked points plus the turn total reach the target the
// game is won right there — no hold needed.
export function rollPig(state: PigState, value: number): PigRollResult | null {
  if (!isDieValue(value)) return null
  const mover = state.turn
  if (value === 1) {
    return {
      state: { scores: state.scores, turnTotal: 0, turn: other(mover) },
      winner: null,
      busted: true,
    }
  }
  const turnTotal = state.turnTotal + value
  const won = state.scores[mover] + turnTotal >= PIG_TARGET
  return {
    state: { scores: state.scores, turnTotal, turn: mover },
    winner: won ? mover : null,
    busted: false,
  }
}

export interface PigHoldResult {
  state: PigState
  // The player who just reached the target with this hold, or null.
  winner: Player | null
  banked: number
}

// Banking the turn total: it joins the mover's score. Reaching the target
// wins; otherwise the turn passes — even with zero banked, which is legal
// (odd, but a pass is a pass).
export function holdPig(state: PigState): PigHoldResult {
  const mover = state.turn
  const banked = state.turnTotal
  const scores: [number, number] = [state.scores[0], state.scores[1]]
  scores[mover] += banked
  const won = scores[mover] >= PIG_TARGET
  return {
    state: { scores, turnTotal: 0, turn: won ? mover : other(mover) },
    winner: won ? mover : null,
    banked,
  }
}

// Validates a state read from a shared row or a localStorage save: two
// non-negative integer scores, a non-negative integer turn total and a known
// turn. A malformed value means "no game" on the screen, never a crash.
export function isPigState(value: unknown): value is PigState {
  if (!isRecord(value)) return false
  const s = value
  return (
    Array.isArray(s.scores) &&
    s.scores.length === 2 &&
    s.scores.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0) &&
    typeof s.turnTotal === 'number' &&
    Number.isInteger(s.turnTotal) &&
    s.turnTotal >= 0 &&
    (s.turn === 0 || s.turn === 1)
  )
}