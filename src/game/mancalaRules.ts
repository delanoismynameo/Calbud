// Mancala (Kalah) rules, kept apart from the screen so they can be tested.
// The board is 14 slots: indices 0-5 are player one's pits, index 6 is player
// one's store, indices 7-12 are player two's pits, and index 13 is player
// two's store. Sowing runs in index order (counter-clockwise on screen) and
// skips the opponent's store, so a lap never feeds the other side's store.

export type Player = 0 | 1
export type MancalaBoard = number[]
// 'timeout' is set by the screen when a chess-style clock hits zero: the side
// to move loses on time (see Mancala.tsx).
export type MancalaStatus = 'playing' | 'finished' | 'timeout'

export const PITS_PER_SIDE = 6
export const SEEDS_PER_PIT = 4
export const MANCALA_SLOTS = 14

export function other(player: Player): Player {
  return player === 0 ? 1 : 0
}

// The six pit indices a player owns, in sowing order.
export function pitsOf(player: Player): number[] {
  return player === 0 ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12]
}

// The store each player owns; the opponent's is the other one.
export function storeOf(player: Player): number {
  return player === 0 ? 6 : 13
}

export function opponentStoreOf(player: Player): number {
  return player === 0 ? 13 : 6
}

export function emptyMancalaBoard(): MancalaBoard {
  const board = Array<number>(MANCALA_SLOTS).fill(0)
  for (const i of [...pitsOf(0), ...pitsOf(1)]) board[i] = SEEDS_PER_PIT
  return board
}

// True when every pit on `player`'s side is empty.
export function sideEmpty(board: MancalaBoard, player: Player): boolean {
  return pitsOf(player).every((i) => board[i] === 0)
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
  if (!pitsOf(player).includes(pit)) return null
  const seeds = board[pit]
  if (seeds <= 0) return null

  const next = [...board]
  next[pit] = 0
  let cursor = pit
  let remaining = seeds
  // Whether the FINAL seed landed in the mover's store (extra turn).
  let lastInStore = false
  while (remaining > 0) {
    cursor = (cursor + 1) % MANCALA_SLOTS
    // The opponent's store never receives a seed.
    if (cursor === opponentStoreOf(player)) continue
    next[cursor] += 1
    remaining -= 1
    lastInStore = cursor === storeOf(player)
  }

  let status: MancalaStatus = 'playing'
  let winner: Player | null = null
  let nextTurn: Player = other(player)
  if (sideEmpty(next, player) || sideEmpty(next, other(player))) {
    // Sweep both sides into their stores and compare.
    for (const p of [0, 1] as Player[]) {
      let leftover = 0
      for (const i of pitsOf(p)) {
        leftover += next[i]
        next[i] = 0
      }
      next[storeOf(p)] += leftover
    }
    status = 'finished'
    const s0 = next[storeOf(0)]
    const s1 = next[storeOf(1)]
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
  return [board[storeOf(0)], board[storeOf(1)]]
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
  if (!pitsOf(player).includes(pit)) return null
  const seeds = board[pit]
  if (seeds <= 0) return null

  const afterSow = [...board]
  afterSow[pit] = 0
  const slots: number[] = []
  let cursor = pit
  let remaining = seeds
  while (remaining > 0) {
    cursor = (cursor + 1) % MANCALA_SLOTS
    if (cursor === opponentStoreOf(player)) continue
    afterSow[cursor] += 1
    slots.push(cursor)
    remaining -= 1
  }
  return { slots, afterSow }
}