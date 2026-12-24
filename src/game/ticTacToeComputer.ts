import type { Difficulty } from './difficulty'
import { boardWorth, cellWorth } from './lineSearch'
import {
  applyTicTacToeMove,
  legalMoves,
  other,
  sizeOfTicTacToe,
  winLengthOf,
  type Player,
  type TicTacToeBoard,
  type TicTacToeState,
} from './ticTacToeRules'

// The computer opponent for Tic Tac Toe. Chill takes an immediate win, blocks
// an immediate loss, and otherwise plays casually: anywhere on the 3 x 3
// board, and a decent spot on the bigger ones. Savy reads ahead: to the end
// of a 3 x 3 game, several moves on the others.

const WIN = 1e6

const randomPick = (cells: number[], random: () => number): number =>
  cells[Math.min(cells.length - 1, Math.floor(random() * cells.length))]

const immediateWins = (state: TicTacToeState): number[] =>
  legalMoves(state.board).filter((cell) => applyTicTacToeMove(state, cell)?.winner === state.turn)

// Empty cells with the lines they build and break up, best first.
function ranked({ board, turn }: TicTacToeState): { cell: number; score: number }[] {
  const size = sizeOfTicTacToe(board)
  const win = winLengthOf(size)
  return legalMoves(board)
    .map((cell) => ({ cell, score: cellWorth(board, size, win, cell, turn === 0 ? 1 : 2) + cellWorth(board, size, win, cell, turn === 0 ? 2 : 1) }))
    .sort((a, b) => b.score - a.score)
}

function searchDepth({ board, rules }: TicTacToeState): number {
  const size = sizeOfTicTacToe(board)
  if (size === 3) return 9
  if (rules === 'vanishing') return size === 4 ? 6 : 4
  return size === 4 ? 6 : 5
}

// The value of `state` for the player to move. A sooner win and a later loss
// are worth more, so Savy never drags its feet or gives up early.
function search(state: TicTacToeState, depth: number, alpha: number, beta: number): number {
  if (depth === 0) {
    const size = sizeOfTicTacToe(state.board)
    return boardWorth(state.board, size, winLengthOf(size), state.turn === 0 ? 1 : 2)
  }
  let best = Number.NEGATIVE_INFINITY
  for (const { cell } of ranked(state)) {
    best = Math.max(best, scoreMove(state, cell, depth, Math.max(alpha, best), beta))
    if (best >= beta) break
  }
  return best
}

function scoreMove(state: TicTacToeState, cell: number, depth: number, alpha: number, beta: number): number {
  const result = applyTicTacToeMove(state, cell)
  if (!result) return Number.NEGATIVE_INFINITY
  if (result.finished) return result.winner === null ? 0 : WIN + depth
  return -search({ ...state, board: result.board, marks: result.marks, turn: result.turn }, depth - 1, -beta, -alpha)
}

export function computerTicTacToeMove(
  board: TicTacToeBoard,
  player: Player,
  difficulty: Difficulty = 'chill',
  random: () => number = Math.random,
  game: Pick<TicTacToeState, 'rules' | 'marks'> = {},
): number | null {
  const options = legalMoves(board)
  if (options.length === 0) return null
  const state: TicTacToeState = { ...game, board, turn: player }

  const wins = immediateWins(state)
  if (wins.length > 0) return randomPick(wins, random)
  if (difficulty === 'chill') {
    const blocks = immediateWins({ ...state, turn: other(player) })
    if (blocks.length > 0) return randomPick(blocks, random)
    if (sizeOfTicTacToe(board) === 3) return randomPick(options, random)
    const spots = ranked(state)
    return randomPick(spots.filter(({ score }) => score >= spots[0].score * 0.7).map(({ cell }) => cell), random)
  }

  const depth = searchDepth(state)
  let best = Number.NEGATIVE_INFINITY
  let bestCells: number[] = []
  for (const { cell } of ranked(state)) {
    // The window sits just below `best`, so equal moves still tie exactly.
    const score = scoreMove(state, cell, depth, best - 1, Number.POSITIVE_INFINITY)
    if (score > best) {
      best = score
      bestCells = [cell]
    } else if (score === best) bestCells.push(cell)
  }
  return randomPick(bestCells, random)
}
