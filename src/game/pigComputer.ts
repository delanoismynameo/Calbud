import type { Difficulty } from './difficulty'
import { DEFAULT_PIG_OPTIONS, HOG_MAX_DICE, other, type PigMode, type PigOptions, type PigState } from './pigRules'

// The computer opponent for Pig, under the same push-your-luck rules the app
// plays. Decisions are pure — the screen rolls the dice and applies the move.

export type PigDecision = 'roll' | 'hold'

// The turn total each level banks at. Savy's is where one more roll stops
// paying: the points it adds on average against the turn it risks.
const BANK_AT: Record<Exclude<PigMode, 'hog'>, Record<Difficulty, number>> = {
  classic: { chill: 20, savy: 18 },
  'two-dice': { chill: 12, savy: 18 },
  big: { chill: 16, savy: 26 },
  safe: { chill: 15, savy: 36 },
}

// One decision for the player to move. "Chill" always banks at the same turn
// total. "Savy" bends its total with the score — braver when behind (big
// turns are the only way back), safer when well ahead (bank sooner, hand the
// opponent fewer turns) — and in Two Dice also when there is a big score for
// double 1s to wipe.
export function computerPigDecision(state: PigState, difficulty: Difficulty, options: PigOptions = DEFAULT_PIG_OPTIONS): PigDecision {
  const { mode } = options
  // Hog has no holding: every turn is one throw (computerHogDice).
  if (mode === 'hog') return 'roll'
  const turnTotal = state.turnTotal
  const base = BANK_AT[mode][difficulty]
  if (difficulty === 'chill') return turnTotal >= base ? 'hold' : 'roll'
  // At zero there is nothing to lose: every turn starts with a roll.
  if (turnTotal === 0) return 'roll'
  const mover = state.turn
  const mine = state.scores[mover]
  const theirs = state.scores[other(mover)]
  let threshold = mode === 'two-dice' ? base - Math.floor(mine / 20) : base
  if (mine < theirs) threshold += 4
  else if (mine >= theirs + 15) threshold -= 3
  return turnTotal >= threshold ? 'hold' : 'roll'
}

// How likely `count` dice are to add up to at least `need` with no 1 among
// them, and the average points of the throw (0 when a 1 shows).
function hogOdds(count: number, need: number): { win: number; average: number } {
  let sums = new Map<number, number>([[0, 1]])
  for (let die = 0; die < count; die++) {
    const next = new Map<number, number>()
    for (const [sum, chance] of sums) {
      for (let face = 2; face <= 6; face++) next.set(sum + face, (next.get(sum + face) ?? 0) + chance / 6)
    }
    sums = next
  }
  let win = 0
  let average = 0
  for (const [sum, chance] of sums) {
    if (sum >= need) win += chance
    average += sum * chance
  }
  return { win, average }
}

// How many dice the computer throws in Hog. "Chill" throws a cautious two to
// four. "Savy" throws for the best average, and for the best chance to finish
// when the target is within reach.
export function computerHogDice(state: PigState, difficulty: Difficulty, options: PigOptions, random: () => number = Math.random): number {
  if (difficulty === 'chill') return 2 + Math.min(2, Math.floor(random() * 3))
  const need = options.target - state.scores[state.turn]
  let best = 1
  let bestValue = -1
  for (let count = 1; count <= HOG_MAX_DICE; count++) {
    const { win, average } = hogOdds(count, need)
    const value = average + win * 20
    if (value > bestValue) {
      bestValue = value
      best = count
    }
  }
  return best
}
