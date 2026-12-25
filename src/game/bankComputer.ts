import type { Difficulty } from './difficulty'
import { other } from './pigRules'
import { canBank, type BankState } from './bankRules'

// The computer opponent for Bank. Pure decisions: the screen rolls the dice.
// "Go on" means roll with the dice in hand, or pass them after a roll.

const CHILL_BANKS_AT = 100
const SAVY_BANKS_AT = 250

// "Chill" banks as soon as the pot reaches 100. "Savy" waits for a bigger
// pot, and in the last round plays for the win: it banks what puts it ahead
// once you are out, and never settles for a pot that still loses.
export function computerBanks(state: BankState, difficulty: Difficulty, rounds: number): boolean {
  if (!canBank(state)) return false
  if (difficulty === 'chill') return state.pot >= CHILL_BANKS_AT
  const mine = state.scores[state.turn]
  const theirs = state.scores[other(state.turn)]
  const rivalOut = state.banked[other(state.turn)]
  if (state.round >= rounds) {
    if (rivalOut) return mine + state.pot > theirs
    if (mine + state.pot <= theirs) return false
  }
  return state.pot >= SAVY_BANKS_AT
}
