import { describe, expect, it } from 'vitest'
import { computerMealMatchCard, rememberMealMatchCards } from './mealMatchComputer'
import { createMealMatch, type MealMatchState } from './mealMatchRules'

const game = (selected: number[] = []): MealMatchState => ({
  ...createMealMatch(0, () => 0),
  foods: [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5],
  selected,
})

describe('Meal Match computer', () => {
  it('takes an obvious match after the first card when it remembers the pair', () => {
    const memory = Array(12).fill(null)
    memory[1] = 0
    const card = computerMealMatchCard(game([0]), memory, 'chill', () => 0)
    expect(card).toBe(1)
  })

  it('does not use a hidden food to find an obvious match', () => {
    const unfairGame = { ...game([0]), foods: [0, 1, 1, 0, 2, 2, 3, 3, 4, 4, 5, 5] }
    const card = computerMealMatchCard(unfairGame, Array(12).fill(null), 'chill', () => 0)
    expect(card).toBe(1)
  })

  it('does not choose the card already face up', () => {
    const card = computerMealMatchCard(game([0]), Array(12).fill(null), 'savy', () => 0)
    expect(card).not.toBe(0)
  })

  it('uses a known pair on Savy', () => {
    const memory = Array(12).fill(null)
    memory[2] = 1
    memory[5] = 1
    const card = computerMealMatchCard(game(), memory, 'savy', () => 0)
    expect(card === 2 || card === 5).toBe(true)
  })

  it('prefers an unseen card when Savy has no known pair', () => {
    // Two cards seen, different foods: no known pair, so Savy should flip an unseen card.
    const memory = Array(12).fill(null)
    memory[0] = 0
    memory[2] = 1
    const card = computerMealMatchCard(game(), memory, 'savy', () => 0)
    expect(card).toBe(1)
  })

  it('returns null when there is no playable card', () => {
    const finished = { ...game(), status: 'finished' as const }
    expect(computerMealMatchCard(finished, Array(12).fill(null), 'chill')).toBeNull()
  })

  it('remembers only revealed cards', () => {
    const memory = rememberMealMatchCards(Array(12).fill(null), game().foods, [2, 7])
    expect(memory[2]).toBe(1)
    expect(memory[7]).toBe(3)
    expect(memory[0]).toBeNull()
  })
})
