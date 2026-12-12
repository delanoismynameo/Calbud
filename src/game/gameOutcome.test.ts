import { describe, expect, it } from 'vitest'
import { gameOutcome } from './gameOutcome'

describe('gameOutcome', () => {
  it('returns null while the game is still playing', () => {
    expect(gameOutcome(false, 0, 0)).toBeNull()
    expect(gameOutcome(false, null, 1)).toBeNull()
  })

  it('maps a winner to win or loss depending on which side I am', () => {
    expect(gameOutcome(true, 0, 0)).toBe('win')
    expect(gameOutcome(true, 0, 1)).toBe('loss')
    expect(gameOutcome(true, 1, 0)).toBe('loss')
    expect(gameOutcome(true, 1, 1)).toBe('win')
  })

  it('maps a null winner to a draw', () => {
    expect(gameOutcome(true, null, 0)).toBe('draw')
    expect(gameOutcome(true, null, 1)).toBe('draw')
  })
})