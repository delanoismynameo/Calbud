import { fetchTicTacToeGame, saveTicTacToeGame, type TicTacToeGame } from './ticTacToeApi'
import { computerTicTacToeMove } from './ticTacToeComputer'
import {
  applyTicTacToeMove, isTicTacToeBoard, isTicTacToeLastMove, isTicTacToeMarks, sizeOfTicTacToe, startingBoard, TIC_TAC_TOE_CHOICES,
  type TicTacToeBoard, type TicTacToeLastMove, type TicTacToeRules,
} from './ticTacToeRules'
import { isRecord } from './localGame'
import type { MatchRules } from './match'
import { TIC_TAC_TOE_SOURCE } from './useTicTacToeGame'

interface TicTacToePosition {
  board: TicTacToeBoard
  rules: TicTacToeRules
  // The marked cells, oldest first, for the vanishing game.
  marks: number[]
}

export const TIC_TAC_TOE: MatchRules<TicTacToePosition, TicTacToeLastMove, Pick<TicTacToeGame, 'board' | 'rules' | 'marks'>, typeof TIC_TAC_TOE_CHOICES> = {
  id: 'tic-tac-toe',
  source: TIC_TAC_TOE_SOURCE,
  fetchRow: fetchTicTacToeGame,
  saveRow: saveTicTacToeGame,
  choices: TIC_TAC_TOE_CHOICES,
  read: (saved) => {
    if (!isRecord(saved) || !isTicTacToeBoard(saved.board)) return null
    // A game whose marks don't add up plays on as a classic one.
    const marks = isTicTacToeMarks(saved.marks, saved.board) ? saved.marks : null
    return { board: saved.board, rules: saved.rules === 'vanishing' && marks ? 'vanishing' : 'classic', marks: marks ?? [] }
  },
  isLastMove: isTicTacToeLastMove,
  columns: ({ board, rules, marks }) => ({ board, rules, marks }),
  fresh: ({ size, rules }) => ({ board: startingBoard(size), rules, marks: [] }),
  optionsOf: ({ board, rules }) => ({ size: sizeOfTicTacToe(board), rules }),
  play: ({ board, rules, marks }, turn, cell) => {
    const result = applyTicTacToeMove({ board, rules, marks, turn }, cell)
    return result && {
      position: { board: result.board, rules, marks: result.marks },
      turn: result.turn,
      finished: result.finished,
      winner: result.winner,
      lastMove: { player: turn, cell },
    }
  },
  computer: ({ board, rules, marks }, difficulty) => computerTicTacToeMove(board, 1, difficulty, Math.random, { rules, marks }),
}
