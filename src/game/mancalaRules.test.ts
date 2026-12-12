import { describe, expect, it } from 'vitest'
import {
  applyMancalaMove,
  emptyMancalaBoard,
  mancalaScores,
  mancalaSowPath,
  needsRemoteSowAnimation,
  opponentStoreOf,
  other,
  pitsOf,
  sideEmpty,
  storeOf,
} from './mancalaRules'

describe('board helpers', () => {
  it('starts with 4 seeds in every pit and empty stores', () => {
    const board = emptyMancalaBoard()
    expect(board).toHaveLength(14)
    expect(board[6]).toBe(0)
    expect(board[13]).toBe(0)
    for (const i of [...pitsOf(0), ...pitsOf(1)]) expect(board[i]).toBe(4)
  })

  it('maps players to the right pits and stores', () => {
    expect(pitsOf(0)).toEqual([0, 1, 2, 3, 4, 5])
    expect(pitsOf(1)).toEqual([7, 8, 9, 10, 11, 12])
    expect(storeOf(0)).toBe(6)
    expect(storeOf(1)).toBe(13)
    expect(opponentStoreOf(0)).toBe(13)
    expect(opponentStoreOf(1)).toBe(6)
    expect(other(0)).toBe(1)
    expect(other(1)).toBe(0)
  })

  it('sideEmpty sees a finished side', () => {
    const board = emptyMancalaBoard()
    board[2] = 0
    expect(sideEmpty(board, 0)).toBe(false)
    board[0] = 0; board[1] = 0; board[3] = 0; board[4] = 0; board[5] = 0
    expect(sideEmpty(board, 0)).toBe(true)
    expect(sideEmpty(board, 1)).toBe(false)
  })
})

describe('applyMancalaMove', () => {
  it('rejects empty pits, the opponent side and stores', () => {
    const board = emptyMancalaBoard()
    expect(applyMancalaMove(board, 8, 0)).toBeNull() // not player one's pit
    expect(applyMancalaMove(board, 6, 0)).toBeNull() // a store is not playable
    board[3] = 0
    expect(applyMancalaMove(board, 3, 0)).toBeNull() // empty pit
  })

  it('sows forward along its own side and passes the turn', () => {
    const board = emptyMancalaBoard()
    const out = applyMancalaMove(board, 1, 0)!
    // 4 seeds from pit 1 land in pits 2, 3, 4, 5.
    expect(out.board[1]).toBe(0)
    expect(out.board[2]).toBe(5)
    expect(out.board[3]).toBe(5)
    expect(out.board[4]).toBe(5)
    expect(out.board[5]).toBe(5)
    expect(out.board[6]).toBe(0)
    expect(out.nextTurn).toBe(1)
    expect(out.status).toBe('playing')
    expect(out.winner).toBeNull()
  })

  it('sows through the own store and on into the opponent side', () => {
    const board = emptyMancalaBoard()
    board[5] = 9 // one lap plus a bit: store, then opponent's pits
    const out = applyMancalaMove(board, 5, 0)!
    expect(out.board[6]).toBe(1) // own store received a seed
    for (const i of [7, 8, 9, 10, 11, 12]) expect(out.board[i]).toBe(5)
    expect(out.nextTurn).toBe(1)
  })

  it('never drops a seed into the opponent store', () => {
    const board = emptyMancalaBoard()
    board[5] = 15 // a full lap and one: must skip pit 13 entirely
    const out = applyMancalaMove(board, 5, 0)!
    expect(out.board[13]).toBe(0) // opponent store untouched
    expect(out.board[6]).toBe(2) // own store got the two lap seeds
    expect(out.board[5]).toBe(1) // wrapped back around to its own pit
  })

  it('grants an extra turn when the last seed lands in your store', () => {
    const board = emptyMancalaBoard()
    board[5] = 1 // the single seed lands in the store
    const out = applyMancalaMove(board, 5, 0)!
    expect(out.board[6]).toBe(1)
    expect(out.nextTurn).toBe(0)
  })

  it('sweeps the sides and scores when a side runs out', () => {
    const board = emptyMancalaBoard()
    // Player one's last pit holds one seed: sowing it into the store empties
    // player one's side and ends the game.
    for (const i of [0, 1, 2, 3, 4]) board[i] = 0
    board[5] = 1
    const out = applyMancalaMove(board, 5, 0)!
    expect(out.status).toBe('finished')
    // Player two's 24 leftover seeds are swept into their store.
    expect(out.board[6]).toBe(1)
    expect(out.board[13]).toBe(24)
    expect(mancalaScores(out.board)).toEqual([1, 24])
    expect(out.winner).toBe(1)
  })

  it('reports a draw when both stores end equal', () => {
    const board = emptyMancalaBoard()
    // Player one plays their last seed into the store; the sweep then moves
    // player two's single leftover seed into their store, so both stores
    // hold exactly one seed.
    for (const i of [0, 1, 2, 3, 4]) board[i] = 0
    board[5] = 1
    board[7] = 1
    for (const i of [8, 9, 10, 11, 12]) board[i] = 0
    const out = applyMancalaMove(board, 5, 0)!
    expect(out.status).toBe('finished')
    expect(mancalaScores(out.board)).toEqual([1, 1])
    expect(out.winner).toBeNull()
  })

  it('mancalaScores reads both stores', () => {
    const board = emptyMancalaBoard()
    board[6] = 12
    board[13] = 7
    expect(mancalaScores(board)).toEqual([12, 7])
  })
})

describe('mancalaSowPath', () => {
  it('lists the landing slots in sowing order', () => {
    const board = emptyMancalaBoard()
    const path = mancalaSowPath(board, 1, 0)!
    // 4 seeds from pit 1 land in pits 2, 3, 4, 5.
    expect(path.slots).toEqual([2, 3, 4, 5])
    expect(path.afterSow[1]).toBe(0)
    expect(path.afterSow[2]).toBe(5)
    expect(path.afterSow[5]).toBe(5)
  })

  it('walks through the own store and skips the opponent store', () => {
    const board = emptyMancalaBoard()
    board[5] = 15 // a full lap and one: pit 13 must not appear
    const path = mancalaSowPath(board, 5, 0)!
    expect(path.slots).toEqual([6, 7, 8, 9, 10, 11, 12, 0, 1, 2, 3, 4, 5, 6, 7])
    expect(path.slots).not.toContain(13)
  })

  it('agrees with applyMancalaMove on the sown board', () => {
    const board = emptyMancalaBoard()
    board[5] = 9
    const path = mancalaSowPath(board, 5, 0)!
    const out = applyMancalaMove(board, 5, 0)!
    // No sweep happened here, so the sown board matches the outcome exactly.
    expect(path.afterSow).toEqual(out.board)
  })

  it('rejects the same inputs as the move', () => {
    const board = emptyMancalaBoard()
    expect(mancalaSowPath(board, 8, 0)).toBeNull() // not player one's pit
    expect(mancalaSowPath(board, 6, 0)).toBeNull() // a store is not playable
    board[3] = 0
    expect(mancalaSowPath(board, 3, 0)).toBeNull() // empty pit
  })
})

describe('needsRemoteSowAnimation', () => {
  const lm = { pit: 2, player: 1 as const }

  it('is true for a new opponent move on a playing game', () => {
    expect(needsRemoteSowAnimation(lm, 0, null, 't1', 'playing')).toBe(true)
    expect(needsRemoteSowAnimation(lm, 0, 't0', 't1', 'playing')).toBe(true)
  })

  it('is false for my own move, a reset, or an already-seen update', () => {
    expect(needsRemoteSowAnimation({ pit: 2, player: 0 }, 0, null, 't1', 'playing')).toBe(false)
    expect(needsRemoteSowAnimation(null, 0, null, 't1', 'playing')).toBe(false)
    // The same updated_at twice: shown once, not replayed.
    expect(needsRemoteSowAnimation(lm, 0, 't1', 't1', 'playing')).toBe(false)
  })

  it('is false when the game just finished', () => {
    expect(needsRemoteSowAnimation(lm, 0, null, 't1', 'finished')).toBe(false)
  })
})