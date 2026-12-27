import { describe, it, expect, vi, beforeEach } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())

vi.mock('../lib/supabase', () => ({
  supabase: { rpc },
}))

import { addGroceryExtrasRpc } from './useGrocery'

describe('addGroceryExtrasRpc', () => {
  beforeEach(() => {
    rpc.mockReset()
  })

  it('sends only the added items with the same keys the table uses', async () => {
    rpc.mockResolvedValue({ error: null })
    await addGroceryExtrasRpc('2026-11-30', [
      { name: ' Rice ', qty: 150, unit: 'g' },
      { name: 'Milk', qty: null, unit: '' },
    ])
    expect(rpc).toHaveBeenCalledTimes(1)
    const [fn, args] = rpc.mock.calls[0]
    expect(fn).toBe('add_grocery_extras')
    expect(args.p_week_start).toBe('2026-11-30')
    expect(args.p_items).toEqual([
      { key: 'milk||n', name: 'Milk', qty: null, unit: '' },
      { key: 'rice|g|q', name: 'Rice', qty: 150, unit: 'g' },
    ])
  })

  it('puts cup and cups of the same thing on one line', async () => {
    rpc.mockResolvedValue({ error: null })
    await addGroceryExtrasRpc('2026-11-30', [
      { name: 'Milk', qty: 1, unit: 'cup' },
      { name: 'milk', qty: 2, unit: 'cups' },
    ])
    expect(rpc.mock.calls[0][1].p_items).toEqual([{ key: 'milk|cup|q', name: 'Milk', qty: 3, unit: 'cup' }])
  })

  it('does nothing when nothing was added', async () => {
    await addGroceryExtrasRpc('2026-11-30', [])
    expect(rpc).not.toHaveBeenCalled()
  })

  it('throws the database error message', async () => {
    rpc.mockResolvedValue({ error: { message: 'boom' } })
    await expect(
      addGroceryExtrasRpc('2026-11-30', [{ name: 'Egg', qty: 6, unit: 'can' }]),
    ).rejects.toThrow('boom')
  })
})