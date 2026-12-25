import { isRecord } from './localGame'

// Pig: the push-your-luck dice game, kept apart from the screen so it can be
// tested. On a turn the mover rolls again and again: every roll but a 1 adds
// its value to the turn total, a 1 busts the turn and loses it, and "hold"
// banks the turn total into the mover's score. The first player to reach
// the target — banked plus the turn total, the moment a roll or a hold gets
// there — wins. There are no draws.
//
// The modes:
// - classic: one die.
// - two-dice: two dice added up; a 1 loses the turn, double 1s also wipe the
//   mover's whole score.
// - big (Big Pig): two dice; doubles count twice, double 1s are worth 25, a
//   single 1 loses the turn.
// - hog: pick how many dice to throw, once per turn; any 1 scores nothing.
// - safe (Safe Pig): one die; a 1 ends the turn but half the turn is kept.

export const PIG_MODES = ['classic', 'two-dice', 'big', 'hog', 'safe'] as const
export type PigMode = (typeof PIG_MODES)[number]
export const PIG_TARGETS = [100, 50, 200] as const
export const PIG_CHOICES = { mode: PIG_MODES, target: PIG_TARGETS }
export interface PigOptions {
  mode: PigMode
  target: number
}
export const DEFAULT_PIG_OPTIONS: PigOptions = { mode: 'classic', target: 100 }

export const HOG_MAX_DICE = 8
export const BIG_PIG_DOUBLE_ONES = 25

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
  // The (first) die value of a roll; null when the action was a hold.
  value: number | null
  // Every die of the roll. Missing on moves from before the modes.
  dice?: number[]
  // What the roll did, as in PigRollResult. Missing on older moves.
  gained?: number
  kept?: number
  wiped?: boolean
  // True when a 1 ended the turn.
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

// The dice one roll throws: two in the two-dice modes, one otherwise. Hog
// throws as many as the mover picks.
export function diceInMode(mode: PigMode): number {
  return mode === 'two-dice' || mode === 'big' ? 2 : 1
}

export function rollDice(count: number, random: () => number = Math.random): number[] {
  return Array.from({ length: count }, () => rollDie(random))
}

export interface PigRollResult {
  state: PigState
  // The player who just reached the target with this roll, or null.
  winner: Player | null
  // True when a 1 ended the turn.
  busted: boolean
  // Points this roll added to the turn (or, in Hog, to the score).
  gained: number
  // Points kept when a 1 ended the turn: half the turn in Safe Pig, else 0.
  kept: number
  // True when double 1s wiped the mover's whole score (Two Dice).
  wiped: boolean
}

// What a throw is worth, before the turn total: null when a 1 spoils it.
function throwPoints(dice: number[], mode: PigMode): number | null {
  const [a, b] = dice
  if (mode === 'big' && a === b) return a === 1 ? BIG_PIG_DOUBLE_ONES : (a + b) * 2
  return dice.includes(1) ? null : dice.reduce((sum, value) => sum + value, 0)
}

// One throw for the player to move. A 1 ends the turn (each mode says what it
// costs); otherwise the points join the turn total, and the moment the
// mover's banked points plus the turn total reach the target the game is won
// right there. A Hog throw is the whole turn: it banks itself.
export function rollPig(state: PigState, dice: number[], options: PigOptions = DEFAULT_PIG_OPTIONS): PigRollResult | null {
  const { mode, target } = options
  const count = mode === 'hog' ? dice.length : diceInMode(mode)
  if (dice.length !== count || count < 1 || count > HOG_MAX_DICE || !dice.every(isDieValue)) return null
  const mover = state.turn
  const points = throwPoints(dice, mode)
  const scores: [number, number] = [state.scores[0], state.scores[1]]
  if (points === null) {
    const wiped = mode === 'two-dice' && dice.every((value) => value === 1)
    const kept = mode === 'safe' ? Math.floor(state.turnTotal / 2) : 0
    scores[mover] = wiped ? 0 : scores[mover] + kept
    return { state: { scores, turnTotal: 0, turn: other(mover) }, winner: null, busted: true, gained: 0, kept, wiped }
  }
  const turnTotal = state.turnTotal + points
  const won = scores[mover] + turnTotal >= target
  if (mode === 'hog') {
    scores[mover] += turnTotal
    return { state: { scores, turnTotal: 0, turn: won ? mover : other(mover) }, winner: won ? mover : null, busted: false, gained: points, kept: 0, wiped: false }
  }
  return { state: { scores, turnTotal, turn: mover }, winner: won ? mover : null, busted: false, gained: points, kept: 0, wiped: false }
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
export function holdPig(state: PigState, options: PigOptions = DEFAULT_PIG_OPTIONS): PigHoldResult {
  const mover = state.turn
  const banked = state.turnTotal
  const scores: [number, number] = [state.scores[0], state.scores[1]]
  scores[mover] += banked
  const won = scores[mover] >= options.target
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
