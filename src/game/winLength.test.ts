import { describe, expect, it } from 'vitest'
import type { LocalStorageLike } from './localGame'
import { loadWinLength, saveWinLength } from './winLength'

// An in-memory localStorage stub, like the one localGame.test.ts uses.
function memoryStorage(): LocalStorageLike {
  const data = new Map<string, string>()
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
}

describe('winLength preference', () => {
  it('defaults to the classic 4 when nothing is stored', () => {
    expect(loadWinLength('calbud-c4-win', memoryStorage())).toBe(4)
  })

  it('round-trips a saved length', () => {
    const storage = memoryStorage()
    saveWinLength('calbud-c4-win', 5, storage)
    expect(loadWinLength('calbud-c4-win', storage)).toBe(5)
    saveWinLength('calbud-c4-win', 3, storage)
    expect(loadWinLength('calbud-c4-win', storage)).toBe(3)
  })

  it('ignores a value outside 3-5', () => {
    const storage = memoryStorage()
    storage.setItem('calbud-c4-win', JSON.stringify(6))
    expect(loadWinLength('calbud-c4-win', storage)).toBe(4)
  })

  it('ignores corrupt JSON', () => {
    const storage = memoryStorage()
    storage.setItem('calbud-c4-win', '{not json')
    expect(loadWinLength('calbud-c4-win', storage)).toBe(4)
  })
})