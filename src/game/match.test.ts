import { describe, expect, it } from 'vitest'
import { DOTS } from './dotsMatch'
import { GOMOKU } from './gomokuMatch'
import {
  isUntouched, newLocal, newRow, playLocal, playRow, readLocal, rematchRow, reoptionLocal, reoptionRow, resignLocal, resignRow, undoLocal,
  viewOfLocal, viewOfRow,
} from './match'
import { REVERSI } from './reversiMatch'
import { TIC_TAC_TOE } from './ticTacToeMatch'
import { startingBoard } from './reversiRules'

const CLASSIC = { size: 3, rules: 'classic' } as const
const row = () => newRow(TIC_TAC_TOE, 'hh', 'me', CLASSIC)
const local = () => newLocal(TIC_TAC_TOE, CLASSIC, null)
const saved = <T,>(value: T): unknown => JSON.parse(JSON.stringify(value))

describe('the shared row', () => {
  it('a move passes the turn and keeps the rest of the row', () => {
    const start = row()
    const next = playRow(TIC_TAC_TOE, start, 4)!
    expect(next).toMatchObject({ household_id: 'hh', player_one: 'me', turn: 1, status: 'playing', last_move: { player: 0, cell: 4 }, marks: [4] })
    expect(playRow(TIC_TAC_TOE, next, 4)).toBeNull()
    expect(start.board).toEqual(Array(9).fill(0))
  })

  it('a win ends the game and counts once', () => {
    let game = row()
    for (const cell of [0, 3, 1, 4, 2]) game = playRow(TIC_TAC_TOE, game, cell)!
    expect(game).toMatchObject({ status: 'finished', winner: 0, wins_one: 1, wins_two: 0 })
    expect(playRow(TIC_TAC_TOE, game, 8)).toBeNull()
  })

  it('a full board without a line is a draw nobody is credited for', () => {
    let game = row()
    for (const cell of [0, 1, 2, 4, 3, 5, 7, 6, 8]) game = playRow(TIC_TAC_TOE, game, cell)!
    expect(game).toMatchObject({ status: 'finished', winner: null, wins_one: 0, wins_two: 0 })
  })

  it('resigning gives the other side the win, and the next game keeps the board and changes who starts', () => {
    const game = resignRow(playRow(GOMOKU, newRow(GOMOKU, 'hh', 'me', { size: 13, win: 4 }), 0)!, 0)
    expect(game).toMatchObject({ status: 'finished', winner: 1, wins_one: 0, wins_two: 1 })
    const next = rematchRow(GOMOKU, game)!
    expect(next).toMatchObject({ status: 'playing', winner: null, turn: 1, started_by: 1, last_move: null, win_length: 4, wins_two: 1 })
    expect(next.board).toEqual(Array(169).fill(0))
    expect(rematchRow(GOMOKU, next)).toMatchObject({ turn: 0, started_by: 0 })
  })

  it('a broken row is no game', () => {
    expect(viewOfRow(TIC_TAC_TOE, { ...row(), board: [] })).toBeNull()
    expect(viewOfRow(DOTS, { ...newRow(DOTS, 'hh', 'me', { size: 5, rules: 'most' }), lines: [] })).toBeNull()
    expect(rematchRow(TIC_TAC_TOE, { ...row(), board: [] })).toBeNull()
  })

  it('Reversi leaves its rules column out only while the row lacks it', () => {
    const plain = newRow(REVERSI, 'hh', 'me', { size: 8, rules: 'most' })
    expect(plain).not.toHaveProperty('rules')
    expect(playRow(REVERSI, plain, 19)).not.toHaveProperty('rules')
    const fewest = reoptionRow(REVERSI, plain, { size: 6, rules: 'fewest' })
    expect(fewest).toMatchObject({ rules: 'fewest', board: startingBoard(6) })
    expect(reoptionRow(REVERSI, fewest, { size: 6, rules: 'most' }).rules).toBe('most')
  })

  it('a taken square keeps the turn in Dots & Boxes', () => {
    let game = newRow(DOTS, 'hh', 'me', { size: 4, rules: 'most' })
    for (let line = 0; line < game.lines.length; line++) {
      const before = game
      game = playRow(DOTS, game, line)!
      expect(game.turn).toBe(game.last_move!.captured ? before.turn : 1 - before.turn)
    }
    expect(game.status).toBe('finished')
    expect(game.boxes.every((owner) => owner !== 0)).toBe(true)
  })
})

describe('the game against the computer', () => {
  it('undo takes back the answer and your move, and nothing after the end', () => {
    const start = local()
    expect(undoLocal(start)).toBeNull()
    const mine = playLocal(TIC_TAC_TOE, start, 0)!
    const answered = playLocal(TIC_TAC_TOE, mine, 4)!
    expect(isUntouched(start)).toBe(true)
    expect(isUntouched(answered)).toBe(false)
    expect(undoLocal(mine)).toEqual(start)
    expect(undoLocal(answered)).toEqual(start)
    expect(undoLocal(resignLocal(answered))).toBeNull()
  })

  it('undo brings back a mark that vanished', () => {
    let game = newLocal(TIC_TAC_TOE, { size: 3, rules: 'vanishing' }, null)
    for (const cell of [0, 1, 4, 2, 5, 3]) game = playLocal(TIC_TAC_TOE, game, cell)!
    const after = playLocal(TIC_TAC_TOE, game, 7)!
    expect(after.board[0]).toBe(0)
    expect(undoLocal(after)).toEqual(game)
  })

  it('the next game keeps the wins and the other side starts', () => {
    const next = newLocal(TIC_TAC_TOE, CLASSIC, resignLocal(local()))
    expect(next).toMatchObject({ wins: [0, 1], turn: 1, startedBy: 1, status: 'playing', history: [] })
    // The computer has opened, so the options may still change.
    const opened = playLocal(TIC_TAC_TOE, next, 4)!
    expect(isUntouched(opened)).toBe(true)
    expect(reoptionLocal(TIC_TAC_TOE, opened, { size: 5, rules: 'vanishing' })).toMatchObject({ turn: 1, wins: [0, 1], history: [], board: Array(25).fill(0) })
  })

  it('a save comes back as it was', () => {
    const game = playLocal(DOTS, newLocal(DOTS, { size: 4, rules: 'fewest' }, null), 3)!
    expect(readLocal(DOTS, saved(game))).toEqual(game)
    expect(viewOfLocal(game)).toMatchObject({ wins_one: 0, wins_two: 0, rules: 'fewest' })
  })

  it('saves from before this file still open, with undo', () => {
    // What Gomoku wrote before win lengths, and Reversi with its old history.
    const board = Array(100).fill(0)
    const oldGomoku = { board, turn: 0, status: 'playing', winner: null, startedBy: 0, wins: [2, 1] }
    expect(readLocal(GOMOKU, oldGomoku)).toMatchObject({ win: 5, lastMove: null, wins: [2, 1], history: [] })

    const start = startingBoard(8)
    const stood = { board: start, turn: 0, status: 'playing', winner: null, lastMove: null }
    const played = playLocal(REVERSI, newLocal(REVERSI, { size: 8, rules: 'fewest' }, null), 19)!
    const oldReversi = saved({ ...played, history: [stood] })
    expect(undoLocal(readLocal(REVERSI, oldReversi)!)).toMatchObject({ board: start, rules: 'fewest', turn: 0, history: [] })
  })

  it('a broken save is no game', () => {
    for (const broken of [null, {}, { ...local(), board: [1] }, { ...local(), turn: 2 }, { ...local(), wins: [1] }, { ...local(), lastMove: {} }]) {
      expect(readLocal(TIC_TAC_TOE, saved(broken))).toBeNull()
    }
  })
})
