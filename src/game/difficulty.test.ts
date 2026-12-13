import { describe, expect, it } from 'vitest'
import { DIFFICULTY_KEY, isDifficulty, type Difficulty } from './difficulty'
import { loadLocalGame, saveLocalGame, type LocalStorageLike } from './localGame'

// A stub of localStorage, the same shape the local-game tests use.
function stubStorage(): LocalStorageLike & { dump: Map<string, string> } {
  const dump = new Map<string, string>()
  return {
    dump,
    getItem: (key: string) => dump.get(key) ?? null,
    setItem: (key: string, value: string) => { dump.set(key, value) },
    removeItem: (key: string) => { dump.delete(key) },
  }
}

describe('difficulty', () => {
  it('accepts only the two levels', () => {
    expect(isDifficulty('chill')).toBe(true)
    expect(isDifficulty('savy')).toBe(true)
    expect(isDifficulty('hard')).toBe(false)
    expect(isDifficulty(null)).toBe(false)
    expect(isDifficulty(undefined)).toBe(false)
  })

  it('round-trips the pick through storage', () => {
    const storage = stubStorage()
    saveLocalGame(DIFFICULTY_KEY, 'savy' satisfies Difficulty, storage)
    expect(loadLocalGame(DIFFICULTY_KEY, isDifficulty, storage)).toBe('savy')
    saveLocalGame(DIFFICULTY_KEY, 'chill', storage)
    expect(loadLocalGame(DIFFICULTY_KEY, isDifficulty, storage)).toBe('chill')
  })

  it('falls back to nothing on a corrupt or outdated save', () => {
    const storage = stubStorage()
    storage.setItem(DIFFICULTY_KEY, 'not json')
    expect(loadLocalGame(DIFFICULTY_KEY, isDifficulty, storage)).toBeNull()
    storage.setItem(DIFFICULTY_KEY, '"expert"')
    expect(loadLocalGame(DIFFICULTY_KEY, isDifficulty, storage)).toBeNull()
  })
})