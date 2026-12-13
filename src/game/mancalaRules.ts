// Mancala (Kalah) rules, kept apart from the screen so they can be tested.
// There are two board sizes: the standard 14 slots (indices 0-5 are player
// one's pits, index 6 player one's store, indices 7-12 player two's pits, and
// index 13 player two's store, 4 seeds per pit) and the super 18 slots (0-7
// player one's pits, 8 player one's store, 9-16 player two's pits, 17 player
// two's store, 6 seeds per pit). Everything reads the layout from the board's
// own length. Sowing runs in index order (counter-clockwise on screen) and
// skips the opponent's store, so a lap never feeds the other side's store.

import type { BoardSize } from './boardSize'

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

// The board's layout: an 18-slot board is super, anything else standard.
export function mancalaConfig(board: MancalaBoard): MancalaConfig {
  return board.length === SUPER_MANCALA_SLOTS
    ? { pits: SUPER_PITS_PER_SIDE, seeds: SUPER_SEEDS_PER_PIT }
    : { pits: PITS_PER_SIDE, seeds: SEEDS_PER_PIT }
}

export function sizeOfBoard(board: MancalaBoard): BoardSize {
  return board.length === SUPER_MANCALA_SLOTS ? 'super' : 'standard'
}

export function other(player: Player): Player {
  return player === 0 ? 1 : 0
}

// The pit indices a player owns, in sowing order.
export function pitsOf(board: MancalaBoard, player: Player): number[] {
  const { pits } = mancalaConfig(board)
  return player === 0
    ? Array.from({ length: pits }, (_, i) => i)
    : Array.from({ length: pits }, (_, i) => pits + 1 + i)
}

// The store each player owns; the opponent's is the other one.
export function storeOf(board: MancalaBoard, player: Player): number {
  return player === 0 ? mancalaConfig(board).pits : board.length - 1
}

export function opponentStoreOf(board: MancalaBoard, player: Player): number {
  return storeOf(board, player === 0 ? 1 : 0)
}

export function emptyMancalaBoard(size: BoardSize = 'standard'): MancalaBoard {
  const isSuper = size === 'super'
  const board = Array<number>(isSuper ? SUPER_MANCALA_SLOTS : MANCALA_SLOTS).fill(0)
  const pits = isSuper ? SUPER_PITS_PER_SIDE : PITS_PER_SIDE
  const seeds = isSuper ? SUPER_SEEDS_PER_PIT : SEEDS_PER_PIT
  for (let i = 0; i < pits; i++) board[i] = seeds
  for (let i = pits + 1; i < board.length - 1; i++) board[i] = seeds
  return board
}

// True when every pit on `player`'s side is empty.
export function sideEmpty(board: MancalaBoard, player: Player): boolean {
  return pitsOf(board, player).every((i) => board[i] === 0)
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
export function applyMancalaMove(board: MancalaBoard, pit: number, player: Player): MoveOutcome | null {
  if (!pitsOf(board, player).includes(pit)) return null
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
    if (cursor === opponentStoreOf(board, player)) continue
    next[cursor] += 1
    remaining -= 1
    lastInStore = cursor === storeOf(board, player)
  }

  let status: MancalaStatus = 'playing'
  let winner: Player | null = null
  let nextTurn: Player = other(player)
  if (sideEmpty(next, player) || sideEmpty(next, other(player))) {
    // Sweep both sides into their stores and compare.
    for (const p of [0, 1] as Player[]) {
      let leftover = 0
      for (const i of pitsOf(board, p)) {
        leftover += next[i]
        next[i] = 0
      }
      next[storeOf(board, p)] += leftover
    }
    status = 'finished'
    const s0 = next[storeOf(board, 0)]
    const s1 = next[storeOf(board, 1)]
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
export function mancalaScores(board: MancalaBoard): [number, number] {
  return [board[storeOf(board, 0)], board[storeOf(board, 1)]]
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
export function mancalaSowPath(board: MancalaBoard, pit: number, player: Player): SowPath | null {
  if (!pitsOf(board, player).includes(pit)) return null
  const seeds = board[pit]
  if (seeds <= 0) return null

  const afterSow = [...board]
  afterSow[pit] = 0
  const slots: number[] = []
  let cursor = pit
  let remaining = seeds
  while (remaining > 0) {
    cursor = (cursor + 1) % board.length
    if (cursor === opponentStoreOf(board, player)) continue
    afterSow[cursor] += 1
    slots.push(cursor)
    remaining -= 1
  }
  return { slots, afterSow }
}