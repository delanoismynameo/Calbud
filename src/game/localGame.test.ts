import { describe, expect, it } from 'vitest'
import { isRecord, loadLocalGame, saveLocalGame, type LocalStorageLike } from './localGame'

// A localStorage stub backed by a Map.
function stubStorage(): LocalStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { data.set(key, value) },
    removeItem: (key) => { data.delete(key) },
  }
}

const isMode = (value: unknown): value is 'partner' | 'computer' =>
  value === 'partner' || value === 'computer'

describe('loadLocalGame / saveLocalGame', () => {
  it('returns null when the key is missing or storage is unavailable', () => {
    const storage = stubStorage()
    expect(loadLocalGame('k', isMode, storage)).toBeNull()
    expect(loadLocalGame('k', isMode, null)).toBeNull()
  })

  it('round-trips a value that passes the check', () => {
    const storage = stubStorage()
    saveLocalGame('k', 'computer', storage)
    expect(loadLocalGame('k', isMode, storage)).toBe('computer')
  })

  it('rejects corrupt data, the wrong shape, and values that fail the check', () => {
    const storage = stubStorage()
    storage.data.set('k', '{not json')
    expect(loadLocalGame('k', isMode, storage)).toBeNull()
    storage.data.set('k', '42')
    expect(loadLocalGame('k', isMode, storage)).toBeNull()
    storage.data.set('k', '"partner"')
    expect(loadLocalGame('k', isMode, storage)).toBe('partner')
  })

  it('ignores a storage that throws (blocked or full)', () => {
    const broken: LocalStorageLike = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('full') },
      removeItem: () => {},
    }
    expect(loadLocalGame('k', isMode, broken)).toBeNull()
    expect(() => saveLocalGame('k', 'computer', broken)).not.toThrow()
  })
})

describe('isRecord', () => {
  it('accepts plain objects and rejects everything else', () => {
    expect(isRecord({})).toBe(true)
    expect(isRecord(null)).toBe(false)
    expect(isRecord('text')).toBe(false)
    expect(isRecord(42)).toBe(false)
    expect(isRecord(undefined)).toBe(false)
  })
})