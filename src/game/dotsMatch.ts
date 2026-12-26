import { fetchDotsGame, saveDotsGame, type DotsGame } from './dotsApi'
import { computerDotsLine } from './dotsComputer'
import {
  applyDotsMove, DOTS_CHOICES, dotsWinner, emptyDotsState, isDotsLastMove, isDotsState, sizeOfDots,
  type DotsLastMove, type DotsRules, type DotsValue,
} from './dotsRules'
import { isRecord } from './localGame'
import type { MatchRules } from './match'
import { DOTS_SOURCE } from './useDotsGame'

interface DotsPosition {
  lines: DotsValue[]
  boxes: DotsValue[]
  rules: DotsRules
}

export const DOTS: MatchRules<DotsPosition, DotsLastMove, Pick<DotsGame, 'lines' | 'boxes' | 'rules'>, typeof DOTS_CHOICES> = {
  id: 'dots',
  source: DOTS_SOURCE,
  fetchRow: fetchDotsGame,
  saveRow: saveDotsGame,
  choices: DOTS_CHOICES,
  read: (saved) => {
    if (!isDotsState(saved)) return null
    return { lines: saved.lines, boxes: saved.boxes, rules: isRecord(saved) && saved.rules === 'fewest' ? 'fewest' : 'most' }
  },
  isLastMove: isDotsLastMove,
  columns: ({ lines, boxes, rules }) => ({ lines, boxes, rules }),
  fresh: ({ size, rules }) => {
    const { lines, boxes } = emptyDotsState(size)
    return { lines, boxes, rules }
  },
  optionsOf: ({ boxes, rules }) => ({ size: sizeOfDots({ boxes }), rules }),
  play: ({ lines, boxes, rules }, turn, line) => {
    const result = applyDotsMove({ lines, boxes, turn }, line)
    return result && {
      position: { lines: result.state.lines, boxes: result.state.boxes, rules },
      turn: result.turn,
      finished: result.finished,
      winner: result.finished ? dotsWinner(result.state, rules) : null,
      lastMove: { player: turn, line, captured: result.captured },
    }
  },
  computer: ({ lines, boxes, rules }, difficulty) => computerDotsLine({ lines, boxes, turn: 1 }, difficulty, rules),
}
