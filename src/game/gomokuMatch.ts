import { fetchGomokuGame, saveGomokuGame, type GomokuGame } from './gomokuApi'
import { computerGomokuMove } from './gomokuComputer'
import {
  applyGomokuMove, DEFAULT_WIN_LENGTH, emptyGomokuBoard, GOMOKU_CHOICES, isGomokuBoard, isGomokuLastMove, isGomokuWinLength, sizeOfGomoku,
  type GomokuBoard, type GomokuLastMove, type GomokuWinLength,
} from './gomokuRules'
import { isRecord } from './localGame'
import type { MatchRules } from './match'
import { GOMOKU_SOURCE } from './useGomokuGame'

interface GomokuPosition {
  board: GomokuBoard
  // How many in a row win.
  win: GomokuWinLength
}

export const GOMOKU: MatchRules<GomokuPosition, GomokuLastMove, Pick<GomokuGame, 'board' | 'win_length'>, typeof GOMOKU_CHOICES> = {
  id: 'gomoku',
  source: GOMOKU_SOURCE,
  fetchRow: fetchGomokuGame,
  saveRow: saveGomokuGame,
  choices: GOMOKU_CHOICES,
  read: (saved) => {
    if (!isRecord(saved) || !isGomokuBoard(saved.board)) return null
    // The shared row and a save on this device name it differently, and older
    // ones lack it.
    const win = saved.win_length ?? saved.win
    return { board: saved.board, win: isGomokuWinLength(win) ? win : DEFAULT_WIN_LENGTH }
  },
  isLastMove: isGomokuLastMove,
  columns: ({ board, win }) => ({ board, win_length: win }),
  fresh: ({ size, win }) => ({ board: emptyGomokuBoard(size), win }),
  optionsOf: ({ board, win }) => ({ size: sizeOfGomoku(board), win }),
  play: ({ board, win }, turn, cell) => {
    const result = applyGomokuMove({ board, turn }, cell, win)
    return result && {
      position: { board: result.board, win },
      turn: result.turn,
      finished: result.finished,
      winner: result.winner,
      lastMove: { player: turn, cell },
    }
  },
  computer: ({ board, win }, difficulty) => computerGomokuMove(board, 1, difficulty, win),
}
