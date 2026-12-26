import { fetchReversiGame, saveReversiGame, type ReversiGame } from './reversiApi'
import { computerReversiMove } from './reversiComputer'
import {
  applyReversiMove, isReversiBoard, isReversiLastMove, REVERSI_CHOICES, reversiWinner, sizeOfReversi, startingBoard,
  type ReversiBoard, type ReversiLastMove, type ReversiRules,
} from './reversiRules'
import { isRecord } from './localGame'
import type { MatchRules } from './match'
import { REVERSI_SOURCE } from './useReversiGame'

interface ReversiPosition {
  board: ReversiBoard
  rules: ReversiRules
}

export const REVERSI: MatchRules<ReversiPosition, ReversiLastMove, Pick<ReversiGame, 'board' | 'rules'>, typeof REVERSI_CHOICES> = {
  id: 'reversi',
  source: REVERSI_SOURCE,
  fetchRow: fetchReversiGame,
  saveRow: saveReversiGame,
  choices: REVERSI_CHOICES,
  read: (saved) =>
    isRecord(saved) && isReversiBoard(saved.board) ? { board: saved.board, rules: saved.rules === 'fewest' ? 'fewest' : 'most' } : null,
  isLastMove: isReversiLastMove,
  // The rules column is newer than the table: leave it out of plain games on a
  // row that doesn't have it yet, so they save either way.
  columns: ({ board, rules }, before) => (rules === 'most' && before?.rules === undefined ? { board } : { board, rules }),
  fresh: ({ size, rules }) => ({ board: startingBoard(size), rules }),
  optionsOf: ({ board, rules }) => ({ size: sizeOfReversi(board), rules }),
  play: ({ board, rules }, turn, cell) => {
    const result = applyReversiMove({ board, turn }, cell)
    return result && {
      position: { board: result.board, rules },
      turn: result.turn,
      finished: result.finished,
      winner: result.finished ? reversiWinner(result.board, rules) : null,
      lastMove: { player: turn, cell, flips: result.flips, passed: result.passed },
    }
  },
  computer: ({ board, rules }, difficulty) => computerReversiMove(board, 1, difficulty, rules),
}
