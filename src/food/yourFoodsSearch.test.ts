import { describe, it, expect } from 'vitest'
import type { FoodResult } from './types'
import { matchesQuery, householdMatches } from './householdFoods'

function food(name: string): FoodResult {
  return {
    source: 'usda',
    sourceId: '0',
    name,
    brand: null,
    servingG: null,
    servingLabel: null,
    unit: 'g',
    kcal100g: 0,
    protein100g: 0,
    carbs100g: 0,
    fat100g: 0,
    fiber100g: null,
    sugar100g: null,
    sodiumMg100g: null,
    barcode: null,
  }
}

// "Your foods" search: 'berry' must find 'Berries' and the other way round (words() in rank.ts
// gives both the same stem), while half-typed words such as 'berr' and 'cooki' keep working
// because matchesQuery matches a query word as a prefix of a name word.
describe('your foods search with -ies plurals', () => {
  it("'berry' finds 'Berries'", () => {
    expect(matchesQuery(food('Berries'), 'berry')).toBe(true)
    expect(householdMatches([food('Berries')], 'berry').map(f => f.name)).toEqual(['Berries'])
  })

  it("'berries' finds 'Berry'", () => {
    expect(matchesQuery(food('Berry'), 'berries')).toBe(true)
    expect(householdMatches([food('Berry')], 'berries').map(f => f.name)).toEqual(['Berry'])
  })

  it('half-typed words still find the food', () => {
    expect(matchesQuery(food('Berries'), 'berr')).toBe(true)
    expect(matchesQuery(food('Berries'), 'ber')).toBe(true)
    expect(matchesQuery(food('Cookies'), 'cooki')).toBe(true)
    expect(matchesQuery(food('Cookies'), 'coo')).toBe(true)
  })

  it('cookie and pie searches keep working', () => {
    expect(matchesQuery(food('Cookies'), 'cookie')).toBe(true)
    expect(matchesQuery(food('Apple Pie'), 'pie')).toBe(true)
    expect(matchesQuery(food('Apple Pie'), 'pies')).toBe(true)
  })

  it('does not match an unrelated word', () => {
    expect(matchesQuery(food('Berries'), 'cookie')).toBe(false)
  })
})