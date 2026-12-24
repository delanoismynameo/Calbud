import type { Difficulty } from './difficulty'
import {
  applyTicTacToeMove,
  findTicTacToeWinLine,
  legalMoves,
  other,
  type Player,
  type TicTacToeBoard,
} from './ticTacToeRules'

// The computer opponent for Tic Tac Toe. Chill takes an immediate win, blocks
// an immediate loss, and otherwise picks casually. Savy searches the whole
// remaining game tree and prefers faster wins and slower losses.

function randomPick(cells: number[], random: () => number): number {
  const index = Math.min(cells.length - 1, Math.floor(random() * cells.length))
  return cells[index] ?? cells[0]
}

function immediateWins(board: TicTacToeBoard, player: Player): number[] {
  const wins: number[] = []
  for (const cell of legalMoves(board)) {
    const result = applyTicTacToeMove({ board, turn: player }, cell)
    if (result?.winner === player) wins.push(cell)
  }
  return wins
}

// Score from the AI player's point of view. A win is worth more the sooner it
// happens; a loss is worth less the later it happens, so Savy takes the safest
// route through a winning or losing position.
function minimax(board: TicTacToeBoard, turn: Player, ai: Player, depth: number): number {
  if (findTicTacToeWinLine(board, ai) !== null) return 10 - depth
  if (findTicTacToeWinLine(board, other(ai)) !== null) return depth - 10
  const moves = legalMoves(board)
  if (moves.length === 0) return 0

  let best = turn === ai ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY
  for (const cell of moves) {
    const result = applyTicTacToeMove({ board, turn }, cell)
    if (!result) continue
    const score = minimax(result.board, other(turn), ai, depth + 1)
    best = turn === ai ? Math.max(best, score) : Math.min(best, score)
  }
  return best
}

export function computerTicTacToeMove(
  board: TicTacToeBoard,
  player: Player,
  difficulty: Difficulty = 'chill',
  random: () => number = Math.random,
): number | null {
  const options = legalMoves(board)
  if (options.length === 0) return null

  if (difficulty === 'chill') {
    const wins = immediateWins(board, player)
    if (wins.length > 0) return randomPick(wins, random)
    const blocks = immediateWins(board, other(player))
    if (blocks.length > 0) return randomPick(blocks, random)
    return randomPick(options, random)
  }

  let best = Number.NEGATIVE_INFINITY
  let bestCells: number[] = []
  for (const cell of options) {
    const result = applyTicTacToeMove({ board, turn: player }, cell)
    if (!result) continue
    const score = minimax(result.board, other(player), player, 1)
    if (score > best) {
      best = score
      bestCells = [cell]
    } else if (score === best) {
      bestCells.push(cell)
    }
  }
  return bestCells.length > 0 ? randomPick(bestCells, random) : options[0] ?? null
}