import { describe, expect, it } from 'vitest'
import { applyMancalaMove, emptyMancalaBoard, pitsOf, SEEDS_PER_PIT, type MancalaBoard } from './mancalaRules'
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
    const mine = pitsOf(board, 1)
    for (let i = 0; i < 20; i++) {
      const pit = computerPit(board, 1)
      if (pit === null) expect.fail('computer found no pit')
      expect(mine).toContain(pit)
      expect(board[pit]).toBe(SEEDS_PER_PIT)
    }
  })
})

describe('computerPit on the super board (8 pits, 6 seeds)', () => {
  it('chill plays a non-empty pit of its own side', () => {
    const board = emptyMancalaBoard('super')
    const mine = pitsOf(board, 1)
    for (let i = 0; i < 20; i++) {
      const pit = computerPit(board, 1, 'chill')
      if (pit === null) expect.fail('computer found no pit')
      expect(mine).toContain(pit)
      expect(board[pit]).toBe(6)
    }
  })

  it('savy plays a non-empty pit of its own side', () => {
    const board = emptyMancalaBoard('super')
    const mine = pitsOf(board, 1)
    for (let i = 0; i < 20; i++) {
      const pit = computerPit(board, 1, 'savy')
      if (pit === null) expect.fail('computer found no pit')
      expect(mine).toContain(pit)
    }
  })

  it('takes the extra turn on the super board', () => {
    // Pit 16 (1 seed) lands in store 17, buying another turn; the stray
    // seeds on both sides keep the game from ending.
    const board = Array(18).fill(0) as MancalaBoard
    board[0] = 1
    board[9] = 6
    board[16] = 1
    expect(computerPit(board, 1, 'chill')).toBe(16)
  })

  it('plays on from a mid-game super board', () => {
    const out = applyMancalaMove(emptyMancalaBoard('super'), 0, 0)!
    const pit = computerPit(out.board, 1, 'chill')
    if (pit === null) expect.fail('computer found no pit')
    expect(pitsOf(out.board, 1)).toContain(pit)
    expect(out.board[pit]).toBeGreaterThan(0)
  })
})

describe('computerPit (savy)', () => {
  it('ends the game when a move wins, over a move that merely plays on', () => {
    // The sweep makes every game-ending move score the same, so what savy
    // really spots is ending AT ALL. Pit 12 (1 seed) lands in store 13 and
    // empties the computer's side: the game ends 6-5, a win. Pit 11 (1 seed)
    // lands in pit 12 and the game rolls on. Both are single-seed sows with
    // no extra turn, so chill picks randomly; savy takes the win, 12.
    const board = boardWith({ 0: 3, 6: 5, 11: 1, 12: 1, 13: 5 })
    for (let i = 0; i < 20; i++) {
      expect(computerPit(board, 1, 'savy')).toBe(12)
    }
  })

  it('prefers the sow that feeds its own store over a neutral one', () => {
    // Pit 12 (2 seeds) puts one seed in store 13; pit 7 (1 seed) lands in
    // pit 8 and feeds nobody. Neither buys an extra turn, so chill picks
    // randomly; savy prefers the store move.
    const board = boardWith({ 0: 1, 7: 1, 12: 2 })
    for (let i = 0; i < 20; i++) {
      expect(computerPit(board, 1, 'savy')).toBe(12)
    }
  })

  it('still takes the extra turn when a move ends in its own store', () => {
    // Pit 12 holds one seed: it lands in store 13, buying another turn.
    const board = boardWith({ 0: 1, 7: 4, 12: 1 })
    expect(computerPit(board, 1, 'savy')).toBe(12)
  })

  it('never plays the human side or an empty pit', () => {
    const board = emptyMancalaBoard()
    const mine = pitsOf(board, 1)
    for (let i = 0; i < 20; i++) {
      const pit = computerPit(board, 1, 'savy')
      if (pit === null) expect.fail('computer found no pit')
      expect(mine).toContain(pit)
    }
  })
})

describe('computerPit on the zigzag board', () => {
  it('chill plays a non-empty pit of its own sections', () => {
    const board = emptyMancalaBoard('zigzag')
    const mine = pitsOf(board, 1, 'zigzag')
    for (let i = 0; i < 20; i++) {
      const pit = computerPit(board, 1, 'chill', 'zigzag')
      if (pit === null) expect.fail('computer found no pit')
      expect(mine).toContain(pit)
      expect(board[pit]).toBe(4)
    }
  })

  it('takes the extra turn through its own store', () => {
    // On a fresh board the only move whose last seed lands in a store is
    // column 2's third pit from the top: four seeds go 10, 11, 12 and the
    // fourth into the top bar.
    const board = emptyMancalaBoard('zigzag')
    board[23] = 0 // the other store-reaching pit, so the choice is deterministic
    expect(computerPit(board, 1, 'chill', 'zigzag')).toBe(9)
    expect(computerPit(board, 1, 'savy', 'zigzag')).toBe(9)
  })

  it('plays on from a mid-game zigzag board', () => {
    const out = applyMancalaMove(emptyMancalaBoard('zigzag'), 0, 0, 'zigzag')!
    const pit = computerPit(out.board, 1, 'chill', 'zigzag')
    if (pit === null) expect.fail('computer found no pit')
    expect(pitsOf(out.board, 1, 'zigzag')).toContain(pit)
    expect(out.board[pit]).toBeGreaterThan(0)
  })
})