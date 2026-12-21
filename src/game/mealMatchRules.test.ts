import { describe, expect, it } from 'vitest'
import {
  createMealMatch,
  flipMealMatchCard,
  isMealMatchState,
  MEAL_MATCH_CARD_COUNT,
  mealMatchScores,
  resolveMealMatchTurn,
  type MealMatchPlayer,
  type MealMatchState,
} from './mealMatchRules'

const foods = (pairs: number[]) => pairs.flatMap((food) => [food, food])

function state(
  cardFoods: number[],
  matched: (MealMatchPlayer | null)[] = Array<MealMatchPlayer | null>(MEAL_MATCH_CARD_COUNT).fill(null),
  turn: MealMatchPlayer = 0,
): MealMatchState {
  return {
    foods: cardFoods,
    matched,
    selected: [],
    awaiting: false,
    turn,
    status: 'playing',
    winner: null,
    last_move: null,
  }
}

describe('Meal Match rules', () => {
  it('creates twelve cards with two of every food', () => {
    const game = createMealMatch(0, () => 0.25)
    expect(game.foods).toHaveLength(MEAL_MATCH_CARD_COUNT)
    expect(game.matched).toHaveLength(MEAL_MATCH_CARD_COUNT)
    for (let food = 0; food < 6; food += 1) {
      expect(game.foods.filter((candidate) => candidate === food)).toHaveLength(2)
    }
    expect(game.turn).toBe(0)
    expect(isMealMatchState(game)).toBe(true)
  })

  it('keeps the turn after a match and awards the pair', () => {
    const game = state(foods([0, 1, 2, 3, 4, 5]))
    const first = flipMealMatchCard(game, 0)
    expect(first?.selected).toEqual([0])
    const matched = first && flipMealMatchCard(first, 1)
    expect(matched?.matched[0]).toBe(0)
    expect(matched?.matched[1]).toBe(0)
    expect(matched?.turn).toBe(0)
    expect(matched?.selected).toEqual([])
    expect(mealMatchScores(matched!.matched)).toEqual([1, 0])
  })

  it('reveals a mismatch, passes the turn, and hides it on resolve', () => {
    // Cards 0 and 1 hold different foods (the list is the board itself, not pairs to double).
    const game = state([0, 1, 0, 1, 2, 2, 3, 3, 4, 4, 5, 5])
    const first = flipMealMatchCard(game, 0)
    const mismatch = first && flipMealMatchCard(first, 1)
    expect(mismatch?.awaiting).toBe(true)
    expect(mismatch?.turn).toBe(1)
    expect(mismatch?.selected).toEqual([0, 1])
    expect(mismatch?.last_move?.matched).toBe(false)
    const resolved = mismatch && resolveMealMatchTurn(mismatch)
    expect(resolved?.awaiting).toBe(false)
    expect(resolved?.selected).toEqual([])
    expect(resolved?.turn).toBe(1)
  })

  it('allows a fast flip to resolve a mismatch before starting the next turn', () => {
    const game = state([0, 1, 0, 1, 2, 2, 3, 3, 4, 4, 5, 5])
    const first = flipMealMatchCard(game, 0)!
    const mismatch = flipMealMatchCard(first, 1)!
    const next = flipMealMatchCard(mismatch, 1)
    expect(next?.awaiting).toBe(false)
    expect(next?.selected).toEqual([1])
    expect(next?.turn).toBe(1)
  })

  it('rejects matched cards, repeated face-up cards, and finished games', () => {
    const game = state(foods([0, 1, 2, 3, 4, 5]))
    expect(flipMealMatchCard(game, -1)).toBeNull()
    const first = flipMealMatchCard(game, 0)!
    expect(flipMealMatchCard(first, 0)).toBeNull()
    const matched = flipMealMatchCard(first, 1)!
    expect(flipMealMatchCard(matched, 0)).toBeNull()
    const finished = { ...matched, status: 'finished' as const, winner: 0 as const }
    expect(flipMealMatchCard(finished, 2)).toBeNull()
  })

  it('finishes with a winner when the last pair is collected', () => {
    const matched: (MealMatchPlayer | null)[] = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, null, null]
    const game = { ...state(foods([0, 1, 2, 3, 4, 5]), matched), selected: [10] }
    const finished = flipMealMatchCard(game, 11)
    expect(finished?.status).toBe('finished')
    expect(finished?.winner).toBe(0)
    expect(mealMatchScores(finished!.matched)).toEqual([4, 2])
  })

  it('finishes as a draw when both players have three pairs', () => {
    const matched: (MealMatchPlayer | null)[] = [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, null, null]
    const game = { ...state(foods([0, 1, 2, 3, 4, 5]), matched), selected: [10] }
    const finished = flipMealMatchCard(game, 11)
    expect(finished?.status).toBe('finished')
    expect(finished?.winner).toBeNull()
    expect(mealMatchScores(finished!.matched)).toEqual([3, 3])
  })

  it('rejects malformed saved states', () => {
    expect(isMealMatchState(null)).toBe(false)
    expect(isMealMatchState({ ...createMealMatch(), foods: [0] })).toBe(false)
    expect(isMealMatchState({ ...createMealMatch(), awaiting: true })).toBe(false)
  })
})
