import { isRecord } from './localGame'
import type { MealMatchMemory } from './mealMatchComputer'
import {
  createMealMatch,
  isMealMatchState,
  MEAL_MATCH_CARD_COUNT,
  MEAL_MATCH_FOODS,
  type MealMatchPlayer,
  type MealMatchState,
} from './mealMatchRules'

// The computer game is device-local. It has the same rules state as the shared
// row, plus its series tally, starting side, and the computer's public memory.
export interface LocalMealMatch extends MealMatchState {
  started_by: MealMatchPlayer
  wins: [number, number]
  memory: MealMatchMemory
}

export const mealMatchLocalKey = (householdId: string) => `calbud-meal-match-local-${householdId}`

export function createLocalMealMatch(
  startedBy: MealMatchPlayer = 0,
  random: () => number = Math.random,
): LocalMealMatch {
  return {
    ...createMealMatch(startedBy, random),
    started_by: startedBy,
    wins: [0, 0],
    memory: Array<number | null>(MEAL_MATCH_CARD_COUNT).fill(null),
  }
}

export function isLocalMealMatch(value: unknown): value is LocalMealMatch {
  if (!isRecord(value) || !isMealMatchState(value)) return false
  if (value.started_by !== 0 && value.started_by !== 1) return false
  if (!Array.isArray(value.wins) || value.wins.length !== 2) return false
  if (!value.wins.every((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0)) return false
  if (!Array.isArray(value.memory) || value.memory.length !== MEAL_MATCH_CARD_COUNT) return false
  return value.memory.every((food) => food === null || (Number.isInteger(food) && food >= 0 && food < MEAL_MATCH_FOODS.length))
}
