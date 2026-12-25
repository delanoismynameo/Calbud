import { describe, expect, it } from 'vitest'
import { changedColumns, type DrawGame } from './drawApi'
import { emptyDrawState, makeGuess, sendDrawing } from './drawRules'

const before: DrawGame = {
  household_id: 'hh-1', player_one: 'a', game_no: 1, started_by: 0, wins_one: 0, wins_two: 0, custom_words: [],
  ...sendDrawing(emptyDrawState(2, 0), 'house', 1, [{ ink: 0, width: 1, points: [0, 0, 10, 10] }])!,
  updated_at: '2026-12-25T12:00:00.000Z',
}

describe('changedColumns', () => {
  it('sends a wrong guess without the drawing or your own words', () => {
    const after = { ...before, ...makeGuess(before, 'castle', 0)!, custom_words: ['old'], updated_at: '2026-12-25T12:00:05.000Z' }
    expect(changedColumns(before, after)).toEqual({ guesses: ['castle'], updated_at: '2026-12-25T12:00:05.000Z' })
  })

  it('keeps a value that was cleared', () => {
    expect(changedColumns(before, { ...before, word: null, level: null })).toEqual({ word: null, level: null })
  })
})
