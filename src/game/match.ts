import type { GameId } from './connect4Api'
import type { Difficulty } from './difficulty'
import type { Choices, OptionsOf } from './gameOptions'
import { isRecord } from './localGame'
import type { GameSource } from './sharedGame'
import { pushUndo, undoSteps, undoTo } from './undo'

// The match around a board game: whose turn it is, who won, the tally, who
// starts next, undo and giving up. It is the same for every game that places
// one thing per tap, so each of those only describes its board (MatchRules).
// Kept apart from the screen so it can be tested; useMatch.ts runs it.

export type Player = 0 | 1
export const other = (player: Player): Player => (player === 0 ? 1 : 0)

export type MatchStatus = 'playing' | 'finished'

// The columns every shared game row has. A game adds its own, such as `board`.
export interface MatchRow<L> {
  household_id: string
  player_one: string
  // Which player (0 = player_one, 1 = the other) started; new games alternate.
  started_by: Player
  turn: Player
  status: MatchStatus
  winner: Player | null
  wins_one: number
  wins_two: number
  last_move: L | null
  updated_at: string
}

interface Standing<L> {
  turn: Player
  status: MatchStatus
  winner: Player | null
  // The last move, or null on a fresh game or a reset.
  lastMove: L | null
}

// What the screen draws, from either kind of game.
export type MatchView<P, L> = P & Standing<L> & { startedBy: Player; wins_one: number; wins_two: number }

interface SavedMatch<P, L> extends Standing<L> {
  startedBy: Player
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
  // How the game stood before each move, for undo. Older saves hold only part
  // of the position; the rest didn't change during the game.
  history: (Partial<P> & Standing<L>)[]
}

// This device's game against the computer, kept in localStorage.
export type LocalMatch<P, L> = P & SavedMatch<P, L>

export interface MoveOutcome<P, L> {
  position: P
  // Whose turn it is next: the opponent, or the mover again.
  turn: Player
  finished: boolean
  // Null for a draw, and while the game goes on.
  winner: Player | null
  lastMove: L
}

// One game's part. P is its position (the board and how it is played), L its
// last move, Cols its columns on the shared row, C the options it offers.
export interface MatchRules<P, L, Cols, C extends Choices> {
  id: GameId
  source: GameSource
  fetchRow: (householdId: string) => Promise<(MatchRow<L> & Cols) | null>
  // Saves `next`, made from `before` (null when no row exists yet): a save
  // made from a row the database has moved past is refused, not written.
  saveRow: (before: (MatchRow<L> & Cols) | null, next: MatchRow<L> & Cols) => Promise<void>
  choices: C
  // The position in a shared row or a local save, or null when it is broken.
  read: (saved: unknown) => P | null
  isLastMove: (value: unknown) => value is L
  // The position as columns, for a row that exists (`before`) or a new one.
  columns: (position: P, before: Cols | null) => Cols
  fresh: (options: OptionsOf<C>) => P
  optionsOf: (position: P) => OptionsOf<C>
  // One move by the side to move, or null when it isn't allowed.
  play: (position: P, turn: Player, spot: number) => MoveOutcome<P, L> | null
  // Where the computer (player 1) plays, or null when it can't.
  computer: (position: P, difficulty: Difficulty) => number | null
}

const isPlayer = (value: unknown): value is Player => value === 0 || value === 1
const winsAfter = (one: number, two: number, winner: Player | null): [number, number] =>
  [one + (winner === 0 ? 1 : 0), two + (winner === 1 ? 1 : 0)]
const now = () => new Date().toISOString()

// ---- The household's shared row ----

// A malformed row counts as "no game", so the start screen offers a fresh one
// instead of crashing: a shared row has outlived its columns before.
export function viewOfRow<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, row: MatchRow<L> & Cols): MatchView<P, L> | null {
  const position = isPlayer(row.turn) ? rules.read(row) : null
  return position && {
    ...position,
    turn: row.turn,
    status: row.status,
    winner: row.winner,
    startedBy: isPlayer(row.started_by) ? row.started_by : 0,
    wins_one: row.wins_one,
    wins_two: row.wins_two,
    lastMove: rules.isLastMove(row.last_move) ? row.last_move : null,
  }
}

export function newRow<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, householdId: string, myId: string, options: OptionsOf<C>): MatchRow<L> & Cols {
  return {
    household_id: householdId,
    player_one: myId,
    started_by: 0,
    turn: 0,
    status: 'playing',
    winner: null,
    wins_one: 0,
    wins_two: 0,
    last_move: null,
    updated_at: now(),
    ...rules.columns(rules.fresh(options), null),
  }
}

export function playRow<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, row: MatchRow<L> & Cols, spot: number): (MatchRow<L> & Cols) | null {
  const view = viewOfRow(rules, row)
  const move = view?.status === 'playing' ? rules.play(view, view.turn, spot) : null
  if (!move) return null
  const [wins_one, wins_two] = winsAfter(row.wins_one, row.wins_two, move.winner)
  return {
    ...row,
    ...rules.columns(move.position, row),
    turn: move.turn,
    status: move.finished ? 'finished' : 'playing',
    winner: move.winner,
    wins_one,
    wins_two,
    last_move: move.lastMove,
    updated_at: now(),
  }
}

export function resignRow<R extends MatchRow<unknown>>(row: R, loser: Player): R {
  const winner = other(loser)
  const [wins_one, wins_two] = winsAfter(row.wins_one, row.wins_two, winner)
  return { ...row, status: 'finished', winner, wins_one, wins_two, updated_at: now() }
}

// The next game on the same board and mode. The other player starts it, so
// nobody starts twice in a row.
export function rematchRow<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, row: MatchRow<L> & Cols): (MatchRow<L> & Cols) | null {
  const view = viewOfRow(rules, row)
  if (!view) return null
  const starter = other(view.startedBy)
  return {
    ...row,
    ...rules.columns(rules.fresh(rules.optionsOf(view)), row),
    started_by: starter,
    turn: starter,
    status: 'playing',
    winner: null,
    last_move: null,
    updated_at: now(),
  }
}

// Other options for a game nobody has moved in yet.
export function reoptionRow<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, row: MatchRow<L> & Cols, options: OptionsOf<C>): MatchRow<L> & Cols {
  return { ...row, ...rules.columns(rules.fresh(options), row), updated_at: now() }
}

// ---- This device's game against the computer ----

export const viewOfLocal = <P, L>(local: LocalMatch<P, L>): MatchView<P, L> => ({ ...local, wins_one: local.wins[0], wins_two: local.wins[1] })

// Reads a save, filling in what older ones lack. Null when it is broken.
export function readLocal<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, saved: unknown): LocalMatch<P, L> | null {
  const isSaved = (value: unknown): value is Omit<SavedMatch<P, L>, 'lastMove' | 'history'> & Partial<SavedMatch<P, L>> =>
    isRecord(value) &&
    isPlayer(value.turn) &&
    (value.status === 'playing' || value.status === 'finished') &&
    (value.winner === null || isPlayer(value.winner)) &&
    isPlayer(value.startedBy) &&
    (value.lastMove === undefined || value.lastMove === null || rules.isLastMove(value.lastMove)) &&
    Array.isArray(value.wins) && value.wins.length === 2 && value.wins.every((n) => typeof n === 'number') &&
    (value.history === undefined || (Array.isArray(value.history) && value.history.every(isRecord)))
  if (!isSaved(saved)) return null
  const position = rules.read(saved)
  return position && {
    ...position,
    turn: saved.turn,
    status: saved.status,
    winner: saved.winner,
    startedBy: saved.startedBy,
    lastMove: saved.lastMove ?? null,
    wins: saved.wins,
    history: saved.history ?? [],
  }
}

// A fresh game: the first one, or the next one after `before`, which the
// other side starts.
export function newLocal<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, options: OptionsOf<C>, before: LocalMatch<P, L> | null): LocalMatch<P, L> {
  const starter = before ? other(before.startedBy) : 0
  return {
    ...rules.fresh(options),
    turn: starter,
    status: 'playing',
    winner: null,
    startedBy: starter,
    lastMove: null,
    wins: before?.wins ?? [0, 0],
    history: [],
  }
}

export function playLocal<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, local: LocalMatch<P, L>, spot: number): LocalMatch<P, L> | null {
  const position = local.status === 'playing' ? rules.read(local) : null
  const move = position && rules.play(position, local.turn, spot)
  if (!move) return null
  const { turn, status, winner, lastMove, wins, history } = local
  return {
    ...local,
    ...move.position,
    turn: move.turn,
    status: move.finished ? 'finished' : 'playing',
    winner: move.winner,
    lastMove: move.lastMove,
    wins: winsAfter(wins[0], wins[1], move.winner),
    history: pushUndo(history, { ...position, turn, status, winner, lastMove }),
  }
}

const turnOf = (stood: { turn: Player }) => stood.turn

// Takes back your last move and the computer's answer to it, or null when
// there is nothing to take back.
export function undoLocal<P, L>(local: LocalMatch<P, L>): LocalMatch<P, L> | null {
  const target = local.status === 'playing' ? undoTo(local.history, turnOf, 0) : null
  if (!target) return null
  return { ...local, ...target, history: local.history.slice(0, local.history.length - undoSteps(local.history, turnOf, 0)) }
}

// Giving up hands the win to the computer.
export function resignLocal<P, L>(local: LocalMatch<P, L>): LocalMatch<P, L> {
  return { ...local, status: 'finished', winner: 1, wins: winsAfter(local.wins[0], local.wins[1], 1) }
}

export function reoptionLocal<P, L, Cols, C extends Choices>(rules: MatchRules<P, L, Cols, C>, local: LocalMatch<P, L>, options: OptionsOf<C>): LocalMatch<P, L> {
  return { ...local, ...rules.fresh(options), turn: local.startedBy, lastMove: null, history: [] }
}

// True until you have made a move; the computer may have opened.
export const isUntouched = <P, L>(local: LocalMatch<P, L>): boolean =>
  local.status === 'playing' && !local.history.some((stood) => stood.turn === 0)
