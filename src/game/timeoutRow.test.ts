import { describe, expect, it } from 'vitest'
import { timeoutRow } from './timeoutRow'
import { emptyBoard } from './connect4'
import type { Connect4Game } from './connect4Api'
import { emptyMancalaBoard } from './mancalaRules'
import type { MancalaGame } from './mancalaApi'

const NOW = '2026-12-25T12:05:00.000Z'
const LAST = '2026-12-25T12:00:00.000Z'

function connect4(turn: 0 | 1): Connect4Game {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    cells: emptyBoard('standard'),
    started_by: 0,
    turn,
    status: 'playing',
    winner: null,
    win_line: null,
    win_length: 4,
    wins_one: 2,
    wins_two: 3,
    colors: {},
    last_move: null,
    timer: { seconds: 300, times: [120, 45], last: LAST },
    updated_at: LAST,
  }
}

function mancala(turn: 0 | 1): MancalaGame {
  return {
    household_id: 'hh-1',
    player_one: 'a',
    board: emptyMancalaBoard('standard'),
    started_by: 0,
    turn,
    status: 'playing',
    winner: null,
    wins_one: 2,
    wins_two: 3,
    last_move: null,
    timer: { seconds: 300, times: [120, 45], last: LAST },
    updated_at: LAST,
  }
}

describe('timeoutRow (Connect Four)', () => {
  it('finishes the game for the player who was not to move, and counts the win once', () => {
    const finished = timeoutRow(connect4(0), NOW)
    expect(finished.status).toBe('timeout')
    expect(finished.winner).toBe(1)
    expect(finished.wins_one).toBe(2)
    expect(finished.wins_two).toBe(4)
  })

  it('puts the loser clock on zero, keeps the other, and stamps the moments', () => {
    const finished = timeoutRow(connect4(0), NOW)
    expect(finished.timer?.times).toEqual([0, 45])
    expect(finished.timer?.last).toBe(NOW)
    expect(finished.updated_at).toBe(NOW)
  })

  it('counts the win for player one when player one was not to move', () => {
    const finished = timeoutRow(connect4(1), NOW)
    expect(finished.winner).toBe(0)
    expect(finished.wins_one).toBe(3)
    expect(finished.wins_two).toBe(3)
    expect(finished.timer?.times).toEqual([120, 0])
  })

  it('keeps everything else and leaves the row it was made from untouched', () => {
    const game = connect4(0)
    const finished = timeoutRow(game, NOW)
    expect(finished.cells).toEqual(game.cells)
    expect(finished.player_one).toBe(game.player_one)
    expect(finished.win_length).toBe(4)
    expect(game.status).toBe('playing')
    expect(game.winner).toBeNull()
    expect(game.wins_two).toBe(3)
    expect(game.timer?.times).toEqual([120, 45])
    expect(game.updated_at).toBe(LAST)
  })
})

describe('timeoutRow (Mancala)', () => {
  it('finishes the row the same way, keeping the board', () => {
    const game = mancala(1)
    const finished = timeoutRow(game, NOW)
    expect(finished.status).toBe('timeout')
    expect(finished.winner).toBe(0)
    expect(finished.wins_one).toBe(3)
    expect(finished.wins_two).toBe(3)
    expect(finished.timer?.times).toEqual([120, 0])
    expect(finished.timer?.last).toBe(NOW)
    expect(finished.updated_at).toBe(NOW)
    expect(finished.board).toEqual(game.board)
    expect(game.status).toBe('playing')
  })
})