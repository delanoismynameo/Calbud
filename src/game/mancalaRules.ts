// Mancala (Kalah) rules, kept apart from the screen so they can be tested.
// There are two classic board sizes: the standard 14 slots (indices 0-5 are
// player one's pits, index 6 player one's store, indices 7-12 player two's
// pits, and index 13 player two's store, 4 seeds per pit) and the super 18
// slots (0-7 player one's pits, 8 player one's store, 9-16 player two's pits,
// 17 player two's store, 6 seeds per pit). Everything reads the layout from
// the board's own length — EXCEPT the two zigzag boards, which share those
// lengths: a zigzag game carries its size on the shared row (board_size) and
// every function takes that size explicitly.
//
// The zigzag board has four COLUMNS of `pits` pits (6 standard, 8 super) and
// exactly two stores, drawn as the top and bottom bars of the screen. As
// player one sees it (player two's view: zigzagColumnsFor), the ring runs
// column 1 (sown top to bottom), MY store, column 2 (bottom to top),
// PARTNER's store, column 3 (top to bottom), MY store, column 4
// (bottom to top), PARTNER's store, then wraps — 4 * (pits + 1) slots. A sow
// out of either of your columns runs down the column and into your store, so
// your store fills from columns 1 and 3 and theirs from 2 and 4. Sowing runs
// in index order and skips the opponent's store slots, so a lap never feeds
// the other side's store. Each store is the pair of slots after its owner's
// two columns; the bars show the sums.

import { isBoardSize, isZigzagSize, type BoardSize } from './boardSize'

export type Player = 0 | 1
export type MancalaBoard = number[]
// 'timeout' is set by the screen when a chess-style clock hits zero: the side
// to move loses on time (see Mancala.tsx).
export type MancalaStatus = 'playing' | 'finished' | 'timeout'

export const PITS_PER_SIDE = 6
export const SEEDS_PER_PIT = 4
export const MANCALA_SLOTS = 14

// The super board: 8 pits a side with 6 seeds = 18 slots.
export const SUPER_PITS_PER_SIDE = 8
export const SUPER_SEEDS_PER_PIT = 6
export const SUPER_MANCALA_SLOTS = SUPER_PITS_PER_SIDE * 2 + 2

export interface MancalaConfig {
  pits: number
  seeds: number
}

// The zigzag boards: four columns of `pits` pits with a store slot after each
// column, so 4 * (pits + 1) slots in total.
export const ZIGZAG_COLUMNS = 4

// How many slots a board of this size has.
export function slotsForSize(size: BoardSize): number {
  const { pits } = mancalaConfig([], size)
  if (isZigzagSize(size)) return ZIGZAG_COLUMNS * (pits + 1)
  return pits === SUPER_PITS_PER_SIDE ? SUPER_MANCALA_SLOTS : MANCALA_SLOTS
}

// The board's layout: pits a side and seeds per pit. Without a size it reads
// the classic layout from the board's own length; a zigzag board shares those
// lengths, so zigzag callers must pass the size from the game row.
export function mancalaConfig(board: MancalaBoard, size?: BoardSize): MancalaConfig {
  const s = size ?? sizeOfBoard(board)
  return s === 'super' || s === 'zigzagSuper'
    ? { pits: SUPER_PITS_PER_SIDE, seeds: SUPER_SEEDS_PER_PIT }
    : { pits: PITS_PER_SIDE, seeds: SEEDS_PER_PIT }
}

export function sizeOfBoard(board: MancalaBoard): BoardSize {
  if (board.length === SUPER_MANCALA_SLOTS) return 'super'
  if (board.length === ZIGZAG_COLUMNS * (SUPER_PITS_PER_SIDE + 1)) return 'zigzagSuper'
  if (board.length === ZIGZAG_COLUMNS * (PITS_PER_SIDE + 1)) return 'zigzag'
  return 'standard'
}

// True for a saved value that is a board of any size: a known slot count, and
// no slot holding more seeds than that whole board has.
export function isMancalaBoard(value: unknown): value is MancalaBoard {
  if (!Array.isArray(value)) return false
  const size = sizeOfBoard(value)
  if (value.length !== slotsForSize(size)) return false
  const total = emptyMancalaBoard(size).reduce((sum, n) => sum + n, 0)
  return value.every((n) => Number.isInteger(n) && n >= 0 && n <= total)
}

// The size a shared game row plays under: the board_size column when it holds
// a valid size (zigzag boards carry it), else the classic layout read from the
// board's own length. Older rows have no column at all.
export function sizeOfGameRow(board: MancalaBoard, boardSize: unknown): BoardSize {
  return isBoardSize(boardSize) ? boardSize : sizeOfBoard(board)
}

export function other(player: Player): Player {
  return player === 0 ? 1 : 0
}

// The pit indices a player owns, in sowing order.
export function pitsOf(board: MancalaBoard, player: Player, size?: BoardSize): number[] {
  const config = mancalaConfig(board, size)
  if (!isZigzagSize(size ?? sizeOfBoard(board))) {
    const { pits } = config
    return player === 0
      ? Array.from({ length: pits }, (_, i) => i)
      : Array.from({ length: pits }, (_, i) => pits + 1 + i)
  }
  // Zigzag: player one owns columns 1 and 3, player two columns 2 and 4.
  // Each column is `pits + 1` slots in sowing order: `pits` pits and then the
  // store slot that follows the column.
  const p = config.pits
  const cols = player === 0 ? [0, 2] : [1, 3]
  return cols.flatMap((c) => Array.from({ length: p }, (_, i) => c * (p + 1) + i))
}

// The zigzag columns from left to right as `viewer` sees them. Player two's
// board starts one column further along the ring, so on both phones your own
// columns are the 1st and 3rd and run down into your store at the bottom.
export function zigzagColumnsFor(viewer: Player): number[] {
  return Array.from({ length: ZIGZAG_COLUMNS }, (_, i) => (i + viewer) % ZIGZAG_COLUMNS)
}

// Every store slot a player owns: the single store on the classic boards,
// the pair of slots after their own two columns on the zigzag (the top and
// bottom bars of the screen show the sums).
export function storeSlotsOf(board: MancalaBoard, player: Player, size?: BoardSize): number[] {
  if (!isZigzagSize(size ?? sizeOfBoard(board))) return [storeOf(board, player, size)]
  const p = mancalaConfig(board, size).pits
  return (player === 0 ? [0, 2] : [1, 3]).map((c) => c * (p + 1) + p)
}

// The store each player owns; the opponent's is the other one. On the zigzag
// boards this is the first of the player's two store slots.
export function storeOf(board: MancalaBoard, player: Player, size?: BoardSize): number {
  if (!isZigzagSize(size ?? sizeOfBoard(board))) {
    return player === 0 ? mancalaConfig(board, size).pits : board.length - 1
  }
  return storeSlotsOf(board, player, size)[0]
}

export function opponentStoreOf(board: MancalaBoard, player: Player, size?: BoardSize): number {
  return storeOf(board, player === 0 ? 1 : 0, size)
}

export function emptyMancalaBoard(size: BoardSize = 'standard'): MancalaBoard {
  const config = mancalaConfig([], size)
  const board = Array<number>(slotsForSize(size)).fill(0)
  if (isZigzagSize(size)) {
    // Every pit of every column is filled; the store slot after each column
    // stays empty.
    const p = config.pits
    for (let c = 0; c < ZIGZAG_COLUMNS; c++) {
      const base = c * (p + 1)
      for (let v = 0; v < p; v++) {
        board[base + v] = config.seeds
      }
    }
    return board
  }
  for (let i = 0; i < config.pits; i++) board[i] = config.seeds
  for (let i = config.pits + 1; i < board.length - 1; i++) board[i] = config.seeds
  return board
}

// True when every pit on `player`'s side is empty.
export function sideEmpty(board: MancalaBoard, player: Player, size?: BoardSize): boolean {
  return pitsOf(board, player, size).every((i) => board[i] === 0)
}

export interface MoveOutcome {
  board: MancalaBoard
  nextTurn: Player
  status: MancalaStatus
  // The bigger store wins; null when the two stores are equal.
  winner: Player | null
}

// Sow the seeds of `pit` for `player`. Returns null when the pit is empty,
// belongs to the other side, or is a store. The last seed landing in the
// mover's own store buys another turn. When a side runs out of seeds the game
// ends: whatever is left in each side's pits is swept into its store, and the
// bigger store wins (a tie leaves winner null).
export function applyMancalaMove(board: MancalaBoard, pit: number, player: Player, size?: BoardSize): MoveOutcome | null {
  if (!pitsOf(board, player, size).includes(pit)) return null
  const seeds = board[pit]
  if (seeds <= 0) return null

  const slots = board.length
  const next = [...board]
  next[pit] = 0
  let cursor = pit
  let remaining = seeds
  const mine = storeSlotsOf(board, player, size)
  const theirs = storeSlotsOf(board, other(player), size)
  // Whether the FINAL seed landed in one of the mover's store slots (extra
  // turn).
  let lastInStore = false
  while (remaining > 0) {
    cursor = (cursor + 1) % slots
    // The opponent's store never receives a seed.
    if (theirs.includes(cursor)) continue
    next[cursor] += 1
    remaining -= 1
    lastInStore = mine.includes(cursor)
  }

  let status: MancalaStatus = 'playing'
  let winner: Player | null = null
  let nextTurn: Player = other(player)
  if (sideEmpty(next, player, size) || sideEmpty(next, other(player), size)) {
    // Sweep both sides into their stores and compare.
    for (const p of [0, 1] as Player[]) {
      let leftover = 0
      for (const i of pitsOf(board, p, size)) {
        leftover += next[i]
        next[i] = 0
      }
      next[storeSlotsOf(board, p, size)[0]] += leftover
    }
    status = 'finished'
    const s0 = mancalaScores(next, size)[0]
    const s1 = mancalaScores(next, size)[1]
    winner = s0 > s1 ? 0 : s1 > s0 ? 1 : null
  }

  return {
    board: next,
    // A last seed in your own store buys another turn, unless the game ended.
    nextTurn: lastInStore && status === 'playing' ? player : nextTurn,
    status,
    winner,
  }
}

// The score line for the screen: both stores, player one first. A zigzag
// store is the sum of the player's two mid-column slots.
export function mancalaScores(board: MancalaBoard, size?: BoardSize): [number, number] {
  const total = (player: Player): number =>
    storeSlotsOf(board, player, size).reduce((sum, i) => sum + board[i], 0)
  return [total(0), total(1)]
}

// What the mover records on the shared row for its last move, so the other
// phone can replay the sow animation on arrival.
export interface LastMove {
  // The pit that was sown.
  pit: number
  // Who sowed it (0 = player_one, 1 = the other player).
  player: Player
}

// True when a shared-row update carries a NEW opponent move the viewer has
// not shown yet: a move exists, it is the opponent's, the game is still
// playing, and this device has not displayed this updated_at before. The
// screen animates it (holding the old board while the seeds fly) instead of
// swapping the board in with no movement.
export function needsRemoteSowAnimation(
  lastMove: LastMove | null,
  myPlayer: Player,
  seenUpdatedAt: string | null,
  updatedAt: string,
  status: MancalaStatus,
): boolean {
  return (
    lastMove !== null &&
    lastMove.player !== myPlayer &&
    status === 'playing' &&
    seenUpdatedAt !== updatedAt
  )
}

export interface SowPath {
  // The slots the seeds land in, in sowing order (the opponent's store is
  // skipped), one entry per seed. The screen uses it to fly each seed from
  // the tapped pit to its slot, one after another.
  slots: number[]
  // The board right after sowing, before any end-of-game sweep.
  afterSow: MancalaBoard
}

// Where the seeds of `pit` travel. Same sowing walk as applyMancalaMove, but
// it stops before the sweep so the animation can show the landing spots and
// the leftover seeds separately. Returns null for the same inputs the move
// rejects (empty pit, other side, a store).
export function mancalaSowPath(board: MancalaBoard, pit: number, player: Player, size?: BoardSize): SowPath | null {
  if (!pitsOf(board, player, size).includes(pit)) return null
  const seeds = board[pit]
  if (seeds <= 0) return null

  const afterSow = [...board]
  afterSow[pit] = 0
  const theirs = storeSlotsOf(board, other(player), size)
  const slots: number[] = []
  let cursor = pit
  let remaining = seeds
  while (remaining > 0) {
    cursor = (cursor + 1) % board.length
    if (theirs.includes(cursor)) continue
    afterSow[cursor] += 1
    slots.push(cursor)
    remaining -= 1
  }
  return { slots, afterSow }
}