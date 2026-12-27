import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryClient } from '../lib/queryClient'
import { createGameSave } from './useGameSave'
import { GAME_MOVED_ON } from './saveGameRow'

// The React-free core of useGameSave, tested with the real query client.
const KEY = ['connect4', 'hh-1'] as const

interface TestRow {
  household_id: string
  updated_at: string
}

const GAME: TestRow = { household_id: 'hh-1', updated_at: '2026-12-25T12:00:00.000Z' }
const NEXT: TestRow = { ...GAME, updated_at: '2026-12-25T12:00:05.000Z' }

let busy: boolean
let saveError: string | null
let invalidations: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  queryClient.clear()
  busy = false
  saveError = null
  invalidations = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('the conflict-aware path (before, next)', () => {
  it('hands the save the row the next was made from, and caches the next', async () => {
    const calls: [TestRow | null, TestRow][] = []
    const save = createGameSave<TestRow>(KEY, (before, next) => { calls.push([before, next]); return Promise.resolve() },
      (value) => { busy = value }, (error) => { saveError = error })
    const saved = await save.persist(NEXT, 'Could not make that move. Try again.', GAME)
    expect(saved).toBe(true)
    expect(calls).toEqual([[GAME, NEXT]])
    expect(queryClient.getQueryData(KEY)).toEqual(NEXT)
    expect(saveError).toBeNull()
    expect(busy).toBe(false)
    expect(invalidations).not.toHaveBeenCalled()
  })

  it('refuses a save the database moved past: error line, no cache write, reload', async () => {
    const save = createGameSave<TestRow>(KEY, (before, next) => { void before; void next; return Promise.reject(new Error(GAME_MOVED_ON)) },
      (value) => { busy = value }, (error) => { saveError = error })
    const saved = await save.persist(NEXT, 'Could not make that move. Try again.', GAME)
    expect(saved).toBe(false)
    expect(saveError).toBe('Could not make that move. Try again.')
    expect(queryClient.getQueryData(KEY)).toBeUndefined()
    expect(invalidations).toHaveBeenCalledTimes(1)
  })

  it('persists quietly when the game has moved on: no error, but the row reloads', async () => {
    const save = createGameSave<TestRow>(KEY, (before, next) => { void before; void next; return Promise.reject(new Error(GAME_MOVED_ON)) },
      (value) => { busy = value }, (error) => { saveError = error })
    const saved = await save.persistQuiet(NEXT, 'Could not record the timeout. Try again.', GAME)
    expect(saved).toBe(false)
    expect(saveError).toBeNull()
    expect(queryClient.getQueryData(KEY)).toBeUndefined()
    expect(invalidations).toHaveBeenCalledTimes(1)
  })

  it('still shows any other failure, quietly or not', async () => {
    const save = createGameSave<TestRow>(KEY, (before, next) => { void before; void next; return Promise.reject(new Error('offline')) },
      (value) => { busy = value }, (error) => { saveError = error })
    expect(await save.persistQuiet(NEXT, 'Could not record the timeout. Try again.', GAME)).toBe(false)
    expect(saveError).toBe('Could not record the timeout. Try again.')
    expect(await save.persist(NEXT, 'Could not make that move. Try again.', GAME)).toBe(false)
    expect(saveError).toBe('Could not make that move. Try again.')
  })

  it('keeps busy true while the save is in flight', async () => {
    let release = () => {}
    const save = createGameSave<TestRow>(KEY, (before, next) => { void before; void next; return new Promise<void>((resolve) => { release = resolve }) },
      (value) => { busy = value }, (error) => { saveError = error })
    const flight = save.persist(NEXT, 'Could not make that move. Try again.', GAME)
    expect(busy).toBe(true)
    release()
    expect(await flight).toBe(true)
    expect(busy).toBe(false)
  })
})

describe('the old single-argument path (Draw & Guess)', () => {
  it('calls the save with the next alone and leaves conflicts to it', async () => {
    const calls: TestRow[] = []
    const save = createGameSave<TestRow>(KEY, (next: TestRow) => { calls.push(next); return Promise.resolve() },
      (value) => { busy = value }, (error) => { saveError = error })
    expect(await save.persist(NEXT, 'Could not save that. Try again.')).toBe(true)
    expect(calls).toEqual([NEXT])
    expect(queryClient.getQueryData(KEY)).toEqual(NEXT)
  })

  it('shows the error line on a failure but does not reload the row', async () => {
    const save = createGameSave<TestRow>(KEY, () => Promise.reject(new Error(GAME_MOVED_ON)),
      (value) => { busy = value }, (error) => { saveError = error })
    expect(await save.persist(NEXT, 'Could not save that. Try again.')).toBe(false)
    expect(saveError).toBe('Could not save that. Try again.')
    expect(invalidations).not.toHaveBeenCalled()
  })
})