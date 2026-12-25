import { isRecord } from './localGame'
import { isDieValue, other, type Player } from './pigRules'

// Bank: the push-your-luck game where everyone shares one pot, kept apart
// from the screen so it can be tested. Two dice go around and every roll
// grows the pot. "Banking" copies the pot into your score and sits you out
// for the rest of the round. A 7 ends the round: whoever has not banked by
// then gets nothing. After the last round the higher score wins.
//
// The first three rolls of a round are safe: a 7 adds 70 points, and by the
// house rule a double counts as a 7, so it adds 70 too. From the fourth roll
// on a 7 ends the round and a double doubles the pot.
//
// At a table anyone may shout "bank" between two rolls. On two phones that
// would be a race, so the turn carries it instead: after your roll you bank
// or pass the dice, and with the dice in hand you bank or roll. Both players
// so get their say between any two rolls. During the safe rolls there is
// nothing to decide, and the dice pass by themselves.

export const BANK_ROUNDS = [10, 5, 15, 20] as const
export const BANK_CHOICES = { rounds: BANK_ROUNDS }
export const SAFE_ROLLS = 3
export const SAFE_SEVEN = 70

export interface BankState {
  scores: [number, number]
  // The shared points of this round.
  pot: number
  // Dice rolls so far this round.
  rolls: number
  // The round being played, from 1.
  round: number
  // Who has banked this round and sits out until the next.
  banked: [boolean, boolean]
  turn: Player
  // True when the player to move has just rolled: bank or pass is next.
  rolled: boolean
}

export type BankStatus = 'playing' | 'finished'

// The last action, so the waiting phone can say what just happened.
export interface BankLastAction {
  player: Player
  kind: 'roll' | 'pass' | 'bank'
  // The dice on the table: the roll itself, or the last roll before a pass or bank.
  dice: [number, number] | null
  // Points a roll added to the pot, or a bank added to the score.
  points: number
  // True when the roll was the 7 that ended the round.
  busted: boolean
}

export interface BankResult {
  state: BankState
  action: BankLastAction
  finished: boolean
  // The higher score once finished; null while playing or on a draw.
  winner: Player | null
}

export function emptyBankState(starter: Player = 0): BankState {
  return { scores: [0, 0], pot: 0, rolls: 0, round: 1, banked: [false, false], turn: starter, rolled: false }
}

// Banking opens once the safe rolls are done: before that the pot can only grow.
export const canBank = (state: BankState): boolean => state.rolls >= SAFE_ROLLS

// The other player is still in this round, so the dice go to them.
const rivalIsIn = (state: BankState): boolean => !state.banked[other(state.turn)]

// The next round, or the end of the game. Rounds take turns to start.
function endRound(state: BankState, action: BankLastAction, rounds: number, startedBy: Player): BankResult {
  if (state.round >= rounds) {
    const [one, two] = state.scores
    return { state: { ...state, pot: 0, rolled: false }, action, finished: true, winner: one === two ? null : one > two ? 0 : 1 }
  }
  const starter = state.round % 2 === 0 ? startedBy : other(startedBy)
  return { state: { ...emptyBankState(starter), scores: state.scores, round: state.round + 1 }, action, finished: false, winner: null }
}

export function rollBank(state: BankState, dice: [number, number], rounds: number, startedBy: Player): BankResult | null {
  if (state.rolled || !dice.every(isDieValue)) return null
  const sum = dice[0] + dice[1]
  const double = dice[0] === dice[1]
  const safe = state.rolls < SAFE_ROLLS
  const action: BankLastAction = { player: state.turn, kind: 'roll', dice, points: 0, busted: false }
  if (sum === 7 && !safe) return endRound(state, { ...action, busted: true }, rounds, startedBy)
  const points = safe ? (sum === 7 || double ? SAFE_SEVEN : sum) : double ? state.pot : sum
  const next = { ...state, pot: state.pot + points, rolls: state.rolls + 1 }
  const rival = rivalIsIn(state)
  const passes = rival && !canBank(next)
  return {
    state: { ...next, turn: passes ? other(state.turn) : state.turn, rolled: rival && !passes },
    action: { ...action, points },
    finished: false,
    winner: null,
  }
}

// Keep playing after your roll: the dice go to the other player.
export function passBank(state: BankState, dice: [number, number] | null): BankResult | null {
  if (!state.rolled) return null
  return {
    state: { ...state, turn: other(state.turn), rolled: false },
    action: { player: state.turn, kind: 'pass', dice, points: 0, busted: false },
    finished: false,
    winner: null,
  }
}

export function bankPot(state: BankState, dice: [number, number] | null, rounds: number, startedBy: Player): BankResult | null {
  if (!canBank(state)) return null
  const mover = state.turn
  const scores: [number, number] = [state.scores[0], state.scores[1]]
  scores[mover] += state.pot
  const banked: [boolean, boolean] = [state.banked[0], state.banked[1]]
  banked[mover] = true
  const next = { ...state, scores, banked }
  const action: BankLastAction = { player: mover, kind: 'bank', dice, points: state.pot, busted: false }
  if (!rivalIsIn(state)) return endRound(next, action, rounds, startedBy)
  return { state: { ...next, turn: other(mover), rolled: false }, action, finished: false, winner: null }
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0

// Validates a state read from a shared row or a localStorage save. A
// malformed value means "no game" on the screen, never a crash.
export function isBankState(value: unknown): value is BankState {
  return (
    isRecord(value) &&
    Array.isArray(value.scores) && value.scores.length === 2 && value.scores.every(isCount) &&
    isCount(value.pot) &&
    isCount(value.rolls) &&
    isCount(value.round) && value.round >= 1 &&
    Array.isArray(value.banked) && value.banked.length === 2 && value.banked.every((b) => typeof b === 'boolean') &&
    (value.turn === 0 || value.turn === 1) &&
    typeof value.rolled === 'boolean'
  )
}

export function isBankAction(value: unknown): value is BankLastAction {
  return (
    isRecord(value) &&
    (value.player === 0 || value.player === 1) &&
    (value.kind === 'roll' || value.kind === 'pass' || value.kind === 'bank') &&
    (value.dice === null || (Array.isArray(value.dice) && value.dice.length === 2 && value.dice.every(isDieValue))) &&
    isCount(value.points) &&
    typeof value.busted === 'boolean'
  )
}
