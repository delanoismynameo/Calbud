import { describe, expect, it } from 'vitest'
import {
  applyMancalaMove,
  emptyMancalaBoard,
  isMancalaBoard,
  mancalaConfig,
  mancalaScores,
  mancalaSowPath,
  needsRemoteSowAnimation,
  opponentStoreOf,
  other,
  pitsOf,
  sideEmpty,
  sizeOfBoard,
  storeOf,
  storeSlotsOf,
  SUPER_MANCALA_SLOTS,
  zigzagColumnsFor,
} from './mancalaRules'

describe('board helpers', () => {
  it('starts with 4 seeds in every pit and empty stores', () => {
    const board = emptyMancalaBoard()
    expect(board).toHaveLength(14)
    expect(board[6]).toBe(0)
    expect(board[13]).toBe(0)
    for (const i of [...pitsOf(board, 0), ...pitsOf(board, 1)]) expect(board[i]).toBe(4)
  })

  it('maps players to the right pits and stores', () => {
    const board = emptyMancalaBoard()
    expect(pitsOf(board, 0)).toEqual([0, 1, 2, 3, 4, 5])
    expect(pitsOf(board, 1)).toEqual([7, 8, 9, 10, 11, 12])
    expect(storeOf(board, 0)).toBe(6)
    expect(storeOf(board, 1)).toBe(13)
    expect(opponentStoreOf(board, 0)).toBe(13)
    expect(opponentStoreOf(board, 1)).toBe(6)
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

describe('super board (8 pits a side, 6 seeds)', () => {
  it('emptyMancalaBoard builds 18 slots with 6 seeds and empty stores', () => {
    const board = emptyMancalaBoard('super')
    expect(board).toHaveLength(SUPER_MANCALA_SLOTS)
    for (let i = 0; i < 8; i++) expect(board[i]).toBe(6)
    for (let i = 9; i < 17; i++) expect(board[i]).toBe(6)
    expect(board[8]).toBe(0)
    expect(board[17]).toBe(0)
  })

  it('mancalaConfig and sizeOfBoard read the layout from the board', () => {
    expect(mancalaConfig(emptyMancalaBoard())).toEqual({ pits: 6, seeds: 4 })
    expect(mancalaConfig(emptyMancalaBoard('super'))).toEqual({ pits: 8, seeds: 6 })
    expect(sizeOfBoard(emptyMancalaBoard())).toBe('standard')
    expect(sizeOfBoard(emptyMancalaBoard('super'))).toBe('super')
  })

  it('maps players to the super pits and stores', () => {
    const s = emptyMancalaBoard('super')
    expect(pitsOf(s, 0)).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(pitsOf(s, 1)).toEqual([9, 10, 11, 12, 13, 14, 15, 16])
    expect(storeOf(s, 0)).toBe(8)
    expect(storeOf(s, 1)).toBe(17)
    expect(opponentStoreOf(s, 0)).toBe(17)
    expect(opponentStoreOf(s, 1)).toBe(8)
  })

  it('grants an extra turn when the last seed lands in the super store', () => {
    // Six seeds from pit 2 land in 3, 4, 5, 6, 7 and the store at 8. The
    // stray seeds on both sides keep the game from ending.
    const board = Array<number>(18).fill(0)
    board[0] = 1
    board[2] = 6
    board[10] = 6
    const out = applyMancalaMove(board, 2, 0)!
    expect(out.nextTurn).toBe(0)
    expect(out.status).toBe('playing')
    expect(out.board[8]).toBe(1)
    expect(out.board[2]).toBe(0)
    for (const i of [3, 4, 5, 6, 7]) expect(out.board[i]).toBe(1)
  })

  it('sows through the own store and skips the opponent store', () => {
    // Player two sows pit 16: the seed order is store 17, then pits 0-4;
    // the opponent store at 8 must never appear.
    const board = Array<number>(18).fill(0)
    board[9] = 1
    board[16] = 6
    const path = mancalaSowPath(board, 16, 1)!
    expect(path.slots).toEqual([17, 0, 1, 2, 3, 4])
    expect(path.slots).not.toContain(8)
  })

  it('sweeps the sides and scores when a side runs out', () => {
    // Player one's last seed sows pit 7 into their own store at 8, emptying
    // their side; the sweep moves player two's six seeds into store 17.
    const board = Array<number>(18).fill(0)
    board[7] = 1
    board[9] = 6
    const out = applyMancalaMove(board, 7, 0)!
    expect(out.status).toBe('finished')
    expect(out.winner).toBe(1)
    expect(out.board[8]).toBe(1)
    expect(out.board[17]).toBe(6)
    for (const i of [...pitsOf(out.board, 0), ...pitsOf(out.board, 1)]) expect(out.board[i]).toBe(0)
    expect(mancalaScores(out.board)).toEqual([1, 6])
  })
})

describe('isMancalaBoard', () => {
  it('accepts a saved board of every size, even with all seeds in one store', () => {
    for (const size of ['standard', 'super', 'zigzag', 'zigzagSuper'] as const) {
      const board = emptyMancalaBoard(size)
      expect(isMancalaBoard(board)).toBe(true)
      const swept = board.map(() => 0)
      swept[storeOf(board, 0, size)] = board.reduce((sum, n) => sum + n, 0)
      expect(isMancalaBoard(swept)).toBe(true)
      swept[storeOf(board, 0, size)] += 1
      expect(isMancalaBoard(swept)).toBe(false)
    }
  })

  it('rejects anything else', () => {
    expect(isMancalaBoard(null)).toBe(false)
    expect(isMancalaBoard([])).toBe(false)
    expect(isMancalaBoard(Array(20).fill(4))).toBe(false)
    expect(isMancalaBoard(Array(14).fill('4'))).toBe(false)
    expect(isMancalaBoard(Array(14).fill(-1))).toBe(false)
  })
})

describe('zigzag boards', () => {
  // Four columns of `pits` pits and exactly TWO stores, drawn as the top and
  // bottom bars: the ring runs column 1 (down), MY store, column 2 (up),
  // PARTNER's store, column 3 (down), MY store, column 4 (up), PARTNER's
  // store, then wraps. So a sow out of column 1 or 3 runs down the column and
  // into the bottom bar; a sow out of column 2 or 4 runs up and into the top
  // bar. Each store is a pair of slots (after each of its owner's columns);
  // the bars show the sums. 4 * (pits + 1) slots.
  const zigzagBoard = emptyMancalaBoard('zigzag')

  it('fills four columns of six pits and leaves the four store slots empty', () => {
    expect(zigzagBoard).toHaveLength(28)
    for (const store of [6, 13, 20, 27]) {
      expect(zigzagBoard[store]).toBe(0)
    }
    for (let i = 0; i < 28; i++) {
      if (i === 6 || i === 13 || i === 20 || i === 27) continue
      expect(zigzagBoard[i]).toBe(4)
    }
  })

  it('maps players to columns 1 and 3 (or 2 and 4) and to their store slots', () => {
    expect(pitsOf(zigzagBoard, 0, 'zigzag')).toEqual([0, 1, 2, 3, 4, 5, 14, 15, 16, 17, 18, 19])
    expect(pitsOf(zigzagBoard, 1, 'zigzag')).toEqual([7, 8, 9, 10, 11, 12, 21, 22, 23, 24, 25, 26])
    expect(storeSlotsOf(zigzagBoard, 0, 'zigzag')).toEqual([6, 20])
    expect(storeSlotsOf(zigzagBoard, 1, 'zigzag')).toEqual([13, 27])
    expect(opponentStoreOf(zigzagBoard, 0, 'zigzag')).toBe(13)
  })

  it('fills player one\'s store from both column 1 and column 3', () => {
    // Sow the third pit of column 1: down the column, then into the bottom bar.
    const fromCol1 = applyMancalaMove(zigzagBoard, 2, 0, 'zigzag')!
    expect(fromCol1.board[2]).toBe(0)
    expect(fromCol1.board[3]).toBe(5)
    expect(fromCol1.board[4]).toBe(5)
    expect(fromCol1.board[5]).toBe(5)
    expect(fromCol1.board[6]).toBe(1) // the bottom bar received a seed
    expect(fromCol1.nextTurn).toBe(0) // last seed in the store: another turn
    // Sow the third pit of column 3: same, into the bottom bar.
    const fromCol3 = applyMancalaMove(zigzagBoard, 16, 0, 'zigzag')!
    expect(fromCol3.board[20]).toBe(1)
    // Neither of the opponent's store slots received a seed.
    expect(fromCol3.board[13]).toBe(0)
    expect(fromCol3.board[27]).toBe(0)
  })

  it('never drops a seed into the opponent store slots', () => {
    const board = [...zigzagBoard]
    board[7] = 12 // a lap's worth: must skip the opponent's store slots 6 and 20
    const out = applyMancalaMove(board, 7, 1, 'zigzag')!
    expect(out.board[6]).toBe(0)
    expect(out.board[20]).toBe(0)
    expect(out.board[13]).toBe(1) // its own top bar took one of the twelve
    expect(out.board[19]).toBe(5)
    expect(out.board[21]).toBe(4) // the lap ended before column 3's first pit
  })

  it('grants an extra turn when the last seed lands in a store slot', () => {
    const board = [...zigzagBoard]
    board[3] = 3 // lands in slots 4, 5 and the store at 6
    const out = applyMancalaMove(board, 3, 0, 'zigzag')!
    expect(out.board[6]).toBe(1)
    expect(out.nextTurn).toBe(0)
    // The second half of the store (column 3's exit) buys a turn too.
    const board2 = [...zigzagBoard]
    board2[19] = 1 // lands in slot 20
    expect(applyMancalaMove(board2, 19, 0, 'zigzag')!.nextTurn).toBe(0)
  })

  it('sows column 2 upward through the top bar', () => {
    // Player two sows column 2 (sown bottom to top): the first seed passes
    // into the top bar and the rest into column 3.
    const out = applyMancalaMove(zigzagBoard, 12, 1, 'zigzag')!
    expect(out.board[13]).toBe(1) // the top bar received a seed
    expect(out.board[14]).toBe(5)
    expect(out.board[15]).toBe(5)
    expect(out.board[16]).toBe(5)
    expect(out.nextTurn).toBe(0) // the last seed left the bar, so the turn passes
  })

  it('rejects the opponent columns and empty pits', () => {
    expect(applyMancalaMove(zigzagBoard, 7, 0, 'zigzag')).toBeNull() // player two's pit
    const board = [...zigzagBoard]
    board[1] = 0
    expect(applyMancalaMove(board, 1, 0, 'zigzag')).toBeNull() // empty
  })

  it('sweeps the columns and scores when a side runs out', () => {
    const board = Array<number>(28).fill(0)
    board[5] = 1 // the single seed lands in store 6, emptying player one's side
    board[9] = 2
    const out = applyMancalaMove(board, 5, 0, 'zigzag')!
    expect(out.status).toBe('finished')
    expect(out.winner).toBe(1)
    expect(out.board[6]).toBe(1)
    expect(out.board[13]).toBe(2) // the sweep moved player two's two seeds
    expect(mancalaScores(out.board, 'zigzag')).toEqual([1, 2])
  })

  it('shows each player their own columns 1st and 3rd, in ring order', () => {
    for (const viewer of [0, 1] as const) {
      const columns = zigzagColumnsFor(viewer)
      const mine = pitsOf(zigzagBoard, viewer, 'zigzag')
      expect(columns.map((c) => mine.includes(c * 7))).toEqual([true, false, true, false])
      // Each column is followed by the next one in sowing order.
      columns.forEach((c, i) => expect(columns[(i + 1) % 4]).toBe((c + 1) % 4))
    }
    expect(zigzagColumnsFor(0)).toEqual([0, 1, 2, 3])
    expect(zigzagColumnsFor(1)).toEqual([1, 2, 3, 0])
  })

  it('scores the sum of both store slots', () => {
    const board = [...zigzagBoard]
    board[6] = 5
    board[20] = 7
    board[13] = 2
    board[27] = 3
    expect(mancalaScores(board, 'zigzag')).toEqual([12, 5])
  })

  it('lays the super zigzag out with eight pits a column', () => {
    const board = emptyMancalaBoard('zigzagSuper')
    expect(board).toHaveLength(36)
    expect(board[8]).toBe(0)
    expect(board[26]).toBe(0)
    expect(pitsOf(board, 0, 'zigzagSuper')).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 18, 19, 20, 21, 22, 23, 24, 25])
    expect(pitsOf(board, 1, 'zigzagSuper')).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 27, 28, 29, 30, 31, 32, 33, 34])
    expect(storeSlotsOf(board, 0, 'zigzagSuper')).toEqual([8, 26])
    // Six seeds from pit 3: down the column, the store, then the next column.
    expect(mancalaSowPath(board, 3, 0, 'zigzagSuper')!.slots).toEqual([4, 5, 6, 7, 8, 9])
  })
})