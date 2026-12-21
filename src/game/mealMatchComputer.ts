import type { Difficulty } from './difficulty'
import {
  MEAL_MATCH_CARD_COUNT,
  type MealMatchState,
} from './mealMatchRules'

export type MealMatchMemory = (number | null)[]

const pick = <T,>(items: T[], random: () => number): T | null => {
  if (items.length === 0) return null
  return items[Math.floor(random() * items.length)]
}

// Remember only cards that were actually revealed. The computer never reads
// the hidden food array to choose a move; it uses this public memory instead.
export function rememberMealMatchCards(
  memory: MealMatchMemory,
  foods: number[],
  cards: number[],
): MealMatchMemory {
  const next = [...memory]
  for (const card of cards) {
    if (Number.isInteger(card) && card >= 0 && card < MEAL_MATCH_CARD_COUNT) next[card] = foods[card]
  }
  return next
}

// Chill takes an obvious match and otherwise plays randomly. Savy also uses
// everything it has seen to look for a known pair, and otherwise flips an
// unseen card to learn something. Both use the same public game state.
export function computerMealMatchCard(
  state: MealMatchState,
  memory: MealMatchMemory,
  difficulty: Difficulty,
  random: () => number = Math.random,
): number | null {
  if (state.status !== 'playing') return null
  const available = state.foods
    .map((_, card) => card)
    .filter((card) => state.matched[card] === null)
  if (available.length === 0) return null

  // The first card of a turn is visible, so an obvious match is fair to both
  // difficulty levels. Never choose the already face-up card again.
  if (state.selected.length === 1) {
    const first = state.selected[0]
    const food = state.foods[first]
    const candidates = available.filter((card) => card !== first && memory[card] === food)
    return pick(candidates.length > 0 ? candidates : available.filter((card) => card !== first), random)
  }

  if (difficulty === 'savy') {
    const known = available
      .map((card) => ({ card, food: memory[card] }))
      .filter((entry): entry is { card: number; food: number } => entry.food !== null)
    const pairFoods = [...new Set(known.map((entry) => entry.food))]
      .filter((food) => known.filter((entry) => entry.food === food).length >= 2)
    if (pairFoods.length > 0) {
      const food = pick(pairFoods, random)
      if (food !== null) return pick(known.filter((entry) => entry.food === food).map((entry) => entry.card), random)
    }
    const unseen = available.filter((card) => memory[card] === null)
    return pick(unseen.length > 0 ? unseen : available, random)
  }

  return pick(available, random)
}
