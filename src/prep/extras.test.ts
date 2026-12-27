import { describe, it, expect } from 'vitest'
import { groceryKey } from './grocery'
import { removeExtra } from './extras'
import type { GroceryItem } from './grocery'

describe('removeExtra', () => {
  it('removes by key and leaves the rest', () => {
    const existing: GroceryItem[] = [
      { name: 'rice', qty: 1, unit: 'cup' },
      { name: 'salt', qty: null, unit: '' },
      { name: 'oil', qty: 2, unit: 'lb' },
    ]
    const result = removeExtra(existing, groceryKey({ name: ' salt ', qty: null, unit: '' }))
    expect(result.length).toBe(2)
    expect(result.find(i => i.name === 'salt')).toBeUndefined()
    expect(result.find(i => i.name === 'rice')).toBeTruthy()
  })

  it('returns same array when key matches nothing', () => {
    const existing: GroceryItem[] = [{ name: 'rice', qty: 1, unit: 'cup' }]
    const result = removeExtra(existing, 'nonexistent')
    expect(result).toEqual([{ name: 'rice', qty: 1, unit: 'cup' }])
  })
})
