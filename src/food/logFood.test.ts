import { describe, it, expect, beforeEach, vi } from 'vitest'
import { logFood } from './logFood'
import type { FoodResult } from './types'

const fake = vi.hoisted(() => ({
  upserts: [] as { table: string; row: Record<string, unknown>; options: unknown }[],
  inserts: [] as { table: string; row: Record<string, unknown> }[],
  foodId: 'food-1' as string | null,
  upsertError: null as { message: string } | null,
  insertError: null as { message: string } | null,
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      upsert: (row: Record<string, unknown>, options: unknown) => {
        fake.upserts.push({ table, row, options })
        return {
          select: (_columns: string) => ({
            single: () => Promise.resolve(
              fake.upsertError != null
                ? { data: null, error: fake.upsertError }
                : { data: { id: fake.foodId }, error: null },
            ),
          }),
        }
      },
      insert: (row: Record<string, unknown>) => {
        fake.inserts.push({ table, row })
        return Promise.resolve({ error: fake.insertError })
      },
    }),
  },
}))

function food(name: string, kcal100g: number, overrides: Partial<FoodResult> = {}): FoodResult {
  return {
    source: 'usda',
    sourceId: '123',
    name,
    brand: null,
    servingG: null,
    servingLabel: null,
    unit: 'g',
    kcal100g,
    protein100g: 0,
    carbs100g: 0,
    fat100g: 0,
    fiber100g: null,
    sugar100g: null,
    sodiumMg100g: null,
    barcode: null,
    ...overrides,
  }
}

const base = {
  grams: 50,
  mealType: 'snack' as const,
  loggedOn: '2026-12-26',
  userId: 'user-1',
  householdId: 'hh-1',
}

beforeEach(() => {
  fake.upserts = []
  fake.inserts = []
  fake.foodId = 'food-1'
  fake.upsertError = null
  fake.insertError = null
})

describe('logFood', () => {
  it('without an original, the foods row gets the logged food and the meal log its numbers', async () => {
    await logFood({ food: food('Cookies', 500), ...base })

    expect(fake.upserts).toHaveLength(1)
    expect(fake.upserts[0].table).toBe('foods')
    expect(fake.upserts[0].options).toEqual({ onConflict: 'household_id,source,source_id' })
    expect(fake.upserts[0].row).toMatchObject({ household_id: 'hh-1', name: 'Cookies', kcal_100g: 500 })

    expect(fake.inserts).toHaveLength(1)
    expect(fake.inserts[0].table).toBe('meal_logs')
    expect(fake.inserts[0].row).toMatchObject({ food_id: 'food-1', name: 'Cookies', quantity_g: 50, kcal: 250 })
  })

  it('with an original, the foods row keeps the original and the meal log gets the edited numbers and name', async () => {
    const original = food('Oatmeal', 378)
    const edited = food('Oatmeal corrected', 400, { brand: 'Quaker' })

    await logFood({ food: edited, original, ...base })

    expect(fake.upserts[0].row).toMatchObject({ household_id: 'hh-1', name: 'Oatmeal', kcal_100g: 378 })
    expect(fake.inserts[0].row).toMatchObject({
      food_id: 'food-1',
      name: 'Oatmeal corrected (Quaker)',
      quantity_g: 50,
      kcal: 200,
    })
  })

  it('throws the upsert error message', async () => {
    fake.upsertError = { message: 'foods upsert failed' }
    await expect(logFood({ food: food('A', 100), ...base })).rejects.toThrow('foods upsert failed')
    expect(fake.inserts).toHaveLength(0)
  })

  it('throws the meal log error message', async () => {
    fake.insertError = { message: 'log insert failed' }
    await expect(logFood({ food: food('A', 100), ...base })).rejects.toThrow('log insert failed')
  })
})