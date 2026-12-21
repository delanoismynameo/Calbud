import type { Difficulty } from './difficulty'
import { other, type PigState } from './pigRules'

// The computer opponent for Pig, under the same push-your-luck rules the app
// plays: roll to grow the turn total, bank it with a hold, bust on a 1.
// Decisions are pure — the screen rolls the die and applies the move.

export type PigDecision = 'roll' | 'hold'

// One decision for the player to move. "Chill" plays the friendly classic:
// keep rolling until the turn total reaches 20, then bank. "Savy" weighs the
// odds: one more roll is worth it while the expected gain beats the bust
// risk (roll while the turn total is at most 17), and the threshold bends
// with the score — braver when behind (big turns are the only way back),
// safer when well ahead (bank sooner, hand the opponent fewer turns).
export function computerPigDecision(state: PigState, difficulty: Difficulty): PigDecision {
  const turnTotal = state.turnTotal
  if (difficulty === 'chill') {
    return turnTotal >= 20 ? 'hold' : 'roll'
  }
  // At zero there is nothing to lose: every turn starts with a roll.
  if (turnTotal === 0) return 'roll'
  const mover = state.turn
  const mine = state.scores[mover]
  const theirs = state.scores[other(mover)]
  let threshold = 18
  if (mine < theirs) threshold = 22
  else if (mine >= theirs + 15) threshold = 15
  return turnTotal >= threshold ? 'hold' : 'roll'
}