import { describe, expect, it } from 'vitest'
import { emptyMancalaBoard, pitsOf, SEEDS_PER_PIT, type MancalaBoard } from './mancalaRules'
import { computerPit } from './mancalaComputer'

// A board with only the listed pits filled, everything else empty.
function boardWith(pits: Record<number, number>): MancalaBoard {
  const board = Array(14).fill(0) as MancalaBoard
  for (const [pit, seeds] of Object.entries(pits)) board[Number(pit)] = seeds
  return board
}

describe('computerPit', () => {
  it('returns null when it has no seeds left', () => {
    const board = boardWith({})
    expect(computerPit(board, 1)).toBeNull()
    // The opening board always has seeds.
    expect(computerPit(emptyMancalaBoard(), 1)).not.toBeNull()
  })

  it('takes the extra turn when a move ends in its own store', () => {
    // Pit 12 holds one seed: it lands in store 13, buying another turn.
    // Pit 7 holds four (no extra turn). Seeds on both sides keep the game
    // from ending when pit 12 is sown.
    const board = boardWith({ 0: 1, 7: 4, 12: 1 })
    expect(computerPit(board, 1)).toBe(12)
  })

  it('takes the biggest extra-turn pile first', () => {
    // Pit 11 (2 seeds) and pit 12 (1 seed) both end in the store; 11 is bigger.
    const board = boardWith({ 0: 1, 7: 4, 11: 2, 12: 1 })
    expect(computerPit(board, 1)).toBe(11)
  })

  it('plays a random own pit when no move buys an extra turn', () => {
    // Pit 7 (4 seeds) lands at 11, pit 8 (4 seeds) at 12: neither reaches 13.
    const board = boardWith({ 0: 1, 7: 4, 8: 4 })
    for (let i = 0; i < 20; i++) {
      expect([7, 8]).toContain(computerPit(board, 1))
    }
  })

  it('never plays the human side or an empty pit', () => {
    // A full opening board: any answer must be a non-empty computer pit.
    const board = emptyMancalaBoard()
    const mine = pitsOf(1)
    for (let i = 0; i < 20; i++) {
      const pit = computerPit(board, 1)
      if (pit === null) expect.fail('computer found no pit')
      expect(mine).toContain(pit)
      expect(board[pit]).toBe(SEEDS_PER_PIT)
    }
  })
})