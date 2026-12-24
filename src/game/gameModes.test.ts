import { describe, expect, it } from 'vitest'
import { computerDominoesMove } from './dominoesComputer'
import { dealDominoes, drawDomino, isDominoesState, playDomino, setOf, DOMINOES_RULES, DOMINOES_SETS } from './dominoesRules'
import { computerDotsLine } from './dotsComputer'
import { applyDotsMove, boxesOfLine, dotsScores, dotsWinner, emptyDotsState, isDotsState, lineCount, linesOfBox, DOTS_RULES, DOTS_SIZES } from './dotsRules'
import type { Difficulty } from './difficulty'
import { optionsHint, readOptions } from './gameOptions'
import { computerGomokuMove } from './gomokuComputer'
import { applyGomokuMove, emptyGomokuBoard, GOMOKU_CHOICES, GOMOKU_SIZES, GOMOKU_WIN_LENGTHS } from './gomokuRules'
import { computerReversiMove } from './reversiComputer'
import { applyReversiMove, isReversiBoard, legalMoves, reversiScores, reversiWinner, startingBoard as reversiStart, REVERSI_RULES, REVERSI_SIZES } from './reversiRules'
import { computerTicTacToeMove } from './ticTacToeComputer'
import { applyTicTacToeMove, isTicTacToeMarks, startingBoard, TIC_TAC_TOE_RULES, TIC_TAC_TOE_SIZES, type TicTacToeState } from './ticTacToeRules'

// Plays the computer against itself on every board and in every mode, so each
// pairing is known to reach a proper end.
type Winner = 0 | 1 | null
type Levels = [Difficulty, Difficulty]

function playReversi(size: (typeof REVERSI_SIZES)[number], rules: (typeof REVERSI_RULES)[number], levels: Levels): Winner {
  let state = { board: reversiStart(size), turn: 0 as 0 | 1 }
  for (;;) {
    const cell = computerReversiMove(state.board, state.turn, levels[state.turn], rules)
    const result = cell === null ? null : applyReversiMove(state, cell)
    if (!result) throw new Error('stuck')
    if (result.finished) {
      const [one, two] = reversiScores(result.board)
      const winner = reversiWinner(result.board, rules)
      expect(winner).toBe(one === two ? null : (one > two) === (rules === 'most') ? 0 : 1)
      return winner
    }
    state = result
  }
}

function playDots(size: (typeof DOTS_SIZES)[number], rules: (typeof DOTS_RULES)[number], levels: Levels): Winner {
  let state = emptyDotsState(size)
  for (;;) {
    const line = computerDotsLine(state, levels[state.turn], rules)
    const result = line === null ? null : applyDotsMove(state, line)
    if (!result) throw new Error('stuck')
    state = { ...result.state, turn: result.turn }
    expect(isDotsState(state)).toBe(true)
    if (result.finished) {
      const [one, two] = dotsScores(state)
      expect(one + two).toBe(size * size)
      return dotsWinner(state, rules)
    }
  }
}

function playGomoku(size: (typeof GOMOKU_SIZES)[number], win: number, levels: Levels): Winner {
  let state = { board: emptyGomokuBoard(size), turn: 0 as 0 | 1 }
  for (;;) {
    const cell = computerGomokuMove(state.board, state.turn, levels[state.turn], win)
    const result = cell === null ? null : applyGomokuMove(state, cell, win)
    if (!result) throw new Error('stuck')
    if (result.finished) return result.winner
    state = result
  }
}

// The vanishing game can go on for ever, so it is cut off after a while.
function playTicTacToe(state: TicTacToeState, levels: Levels, limit = 60): Winner {
  for (let i = 0; i < limit; i++) {
    const cell = computerTicTacToeMove(state.board, state.turn, levels[state.turn], Math.random, state)
    const result = cell === null ? null : applyTicTacToeMove(state, cell)
    if (!result) throw new Error('stuck')
    expect(isTicTacToeMarks(result.marks, result.board)).toBe(true)
    if (result.finished) return result.winner
    state = { ...state, ...result }
  }
  return null
}

// Wins of `one` minus wins of `two`, taking turns to start.
function margin(games: number, play: (levels: Levels) => Winner, one: Difficulty, two: Difficulty): number {
  let lead = 0
  for (let i = 0; i < games; i++) {
    const side = i % 2
    const winner = play(side === 0 ? [one, two] : [two, one])
    if (winner !== null) lead += winner === side ? 1 : -1
  }
  return lead
}

describe('Reversi boards and modes', () => {
  it.each(REVERSI_SIZES.flatMap((size) => REVERSI_RULES.map((rules) => [size, rules] as const)))('%i x %i board, %s discs', (size, rules) => {
    expect(isReversiBoard(reversiStart(size))).toBe(true)
    expect(legalMoves(reversiStart(size), 0)).toHaveLength(4)
    for (let i = 0; i < 6; i++) playReversi(size, rules, i % 2 ? ['chill', 'savy'] : ['savy', 'chill'])
  })

  it('Savy is the stronger one in the fewest game too', () => {
    expect(margin(120, (levels) => playReversi(8, 'fewest', levels), 'savy', 'chill')).toBeGreaterThan(20)
  })
})

describe('Dots & Boxes boards and modes', () => {
  it.each(DOTS_SIZES)('%i squares a side: lines and squares agree', (size) => {
    for (let line = 0; line < lineCount(size); line++) {
      for (const box of boxesOfLine(line, size)) expect(linesOfBox(box, size)).toContain(line)
    }
    for (let box = 0; box < size * size; box++) expect(new Set(linesOfBox(box, size)).size).toBe(4)
    for (const rules of DOTS_RULES) for (let i = 0; i < 4; i++) playDots(size, rules, i % 2 ? ['chill', 'savy'] : ['savy', 'chill'])
  })

  it('Savy is the stronger one in the fewest game too', () => {
    expect(margin(200, (levels) => playDots(5, 'fewest', levels), 'savy', 'chill')).toBeGreaterThan(20)
  })
})

describe('Gomoku boards and win lengths', () => {
  it.each(GOMOKU_SIZES.flatMap((size) => GOMOKU_WIN_LENGTHS.map((win) => [size, win] as const)))('%i board, %i in a row', (size, win) => {
    for (let i = 0; i < 4; i++) playGomoku(size, win, ['chill', 'chill'])
  })

  it('Savy beats Chill', () => {
    expect(margin(10, (levels) => playGomoku(10, 5, levels), 'savy', 'chill')).toBeGreaterThan(3)
  }, 60_000)
})

describe('Tic Tac Toe boards and modes', () => {
  it.each(TIC_TAC_TOE_SIZES.flatMap((size) => TIC_TAC_TOE_RULES.map((rules) => [size, rules] as const)))('%i board, %s', (size, rules) => {
    const fresh: TicTacToeState = { board: startingBoard(size), turn: 0, rules, marks: [] }
    for (let i = 0; i < 6; i++) playTicTacToe(fresh, ['chill', 'chill'])
    // Savy never does worse than Chill over a handful of games.
    if (size === 3) expect(margin(10, (levels) => playTicTacToe(fresh, levels), 'savy', 'chill')).toBeGreaterThanOrEqual(0)
  }, 60_000)
})

describe('Dominoes sets and modes', () => {
  it.each(DOMINOES_SETS.flatMap((set) => DOMINOES_RULES.map((rules) => [set, rules] as const)))('double-%i, %s', (set, rules) => {
    for (let i = 0; i < 40; i++) {
      let state = dealDominoes(0, Math.random, { set, rules })
      const pile = state.pile.length
      expect([state.hands[0].length, pile]).toEqual(set === 6 ? [7, 14] : [9, 37])
      for (;;) {
        const move = computerDominoesMove(state.hands[state.turn], state.chain, 'savy', Math.random, setOf(state))
        const result = move ? playDomino(state, move.tileIndex, move.end) : drawDomino(state)
        if (!result) throw new Error('stuck')
        state = result.state
        expect(isDominoesState(state)).toBe(true)
        if (result.finished) break
      }
      if (rules === 'block') expect(state.pile).toHaveLength(pile)
    }
  })
})

describe('saved options', () => {
  it('fall back to the first choice when missing or unknown', () => {
    expect(readOptions(null, GOMOKU_CHOICES)).toEqual({ size: 10, win: 5 })
    expect(readOptions({ size: 13, win: 9 }, GOMOKU_CHOICES)).toEqual({ size: 13, win: 5 })
  })

  it('say when a pick takes effect', () => {
    expect(optionsHint(true, false, false)).toBeUndefined()
    expect(optionsHint(true, true, false)).toContain('next game')
    expect(optionsHint(false, true, false)).toContain('Locked')
  })
})
