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
// The zigzag board has four sections of `pits / 2` pits (3 standard, 4
// super). In ring order: section 1 (player one's, sown top to bottom),
// player one's store, section 2 (player two's, sown bottom to top), section 3
// (player one's, top to bottom), player two's store, section 4 (player
// two's, bottom to top), then the loop wraps. Sowing runs in index order and
// skips the opponent's store, so a lap never feeds the other side's store.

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
  return board.length === SUPER_MANCALA_SLOTS ? 'super' : 'standard'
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
  // Zigzag: player one owns sections 1 and 3, player two sections 2 and 4.
  const k = config.pits / 2
  const ranges = player === 0
    ? [[0, k - 1], [2 * k + 1, 3 * k]]
    : [[k + 1, 2 * k], [3 * k + 2, 4 * k + 1]]
  return ranges.flatMap(([from, to]) => Array.from({ length: to - from + 1 }, (_, i) => from + i))
}

// The store each player owns; the opponent's is the other one.
export function storeOf(board: MancalaBoard, player: Player, size?: BoardSize): number {
  if (!isZigzagSize(size ?? sizeOfBoard(board))) {
    return player === 0 ? mancalaConfig(board, size).pits : board.length - 1
  }
  // Zigzag stores: player one's sits after section 1, player two's after
  // section 3.
  const k = mancalaConfig(board, size).pits / 2
  return player === 0 ? k : 3 * k + 1
}

export function opponentStoreOf(board: MancalaBoard, player: Player, size?: BoardSize): number {
  return storeOf(board, player === 0 ? 1 : 0, size)
}

export function emptyMancalaBoard(size: BoardSize = 'standard'): MancalaBoard {
  const config = mancalaConfig([], size)
  const board = Array<number>(config.pits === SUPER_PITS_PER_SIDE ? SUPER_MANCALA_SLOTS : MANCALA_SLOTS).fill(0)
  if (isZigzagSize(size)) {
    // Every pit of every section is filled; the two store slots stay empty.
    const k = config.pits / 2
    for (let i = 0; i < board.length; i++) {
      if (i === k || i === 3 * k + 1) continue
      board[i] = config.seeds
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
  // Whether the FINAL seed landed in the mover's store (extra turn).
  let lastInStore = false
  while (remaining > 0) {
    cursor = (cursor + 1) % slots
    // The opponent's store never receives a seed.
    if (cursor === opponentStoreOf(board, player, size)) continue
    next[cursor] += 1
    remaining -= 1
    lastInStore = cursor === storeOf(board, player, size)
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
      next[storeOf(board, p, size)] += leftover
    }
    status = 'finished'
    const s0 = next[storeOf(board, 0, size)]
    const s1 = next[storeOf(board, 1, size)]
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

// The score line for the screen: both stores, player one first.
export function mancalaScores(board: MancalaBoard, size?: BoardSize): [number, number] {
  return [board[storeOf(board, 0, size)], board[storeOf(board, 1, size)]]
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
  const slots: number[] = []
  let cursor = pit
  let remaining = seeds
  while (remaining > 0) {
    cursor = (cursor + 1) % board.length
    if (cursor === opponentStoreOf(board, player, size)) continue
    afterSow[cursor] += 1
    slots.push(cursor)
    remaining -= 1
  }
  return { slots, afterSow }
}