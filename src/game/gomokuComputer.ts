import type { Difficulty } from './difficulty'
import { boardWorth, cellWorth, winsAt, type Stone } from './lineSearch'
import { DEFAULT_WIN_LENGTH, legalMoves, other, sizeOfGomoku, type GomokuBoard, type Player } from './gomokuRules'

// The computer opponent for Gomoku. Both levels win when they can, block a
// line about to be finished, and otherwise weigh every spot by the lines it
// builds and the lines it breaks up. "Chill" looks at the board as it stands
// and settles for any spot that is nearly the best, so it answers an open
// three but can walk into a double threat. "Savy" reads several moves ahead.

const SEARCH_DEPTH = 4
const SEARCH_WIDTH = 8
const WIN = 1e9
// Blocking counts for slightly less than building: with equal chances on both
// sides, it is better to be the one attacking.
const BLOCKING = 0.9
// How close to the best spot Chill's pick has to be.
const CHILL_SLACK = 0.7

const stoneOf = (player: Player): Stone => (player === 0 ? 1 : 2)

const pickRandom = (cells: number[], random: () => number): number =>
  cells[Math.min(cells.length - 1, Math.floor(random() * cells.length))]

// Empty cells with their worth to `me`, best first. Only cells within two
// steps of a stone matter.
function rankCells(board: GomokuBoard, size: number, win: number, me: Stone): { cell: number; score: number }[] {
  const foe: Stone = me === 1 ? 2 : 1
  const near = (cell: number): boolean => {
    const row = Math.floor(cell / size)
    const col = cell % size
    for (let r = Math.max(0, row - 2); r <= Math.min(size - 1, row + 2); r++) {
      for (let c = Math.max(0, col - 2); c <= Math.min(size - 1, col + 2); c++) {
        if (board[r * size + c] !== 0) return true
      }
    }
    return false
  }
  return legalMoves(board)
    .filter(near)
    .map((cell) => ({ cell, score: cellWorth(board, size, win, cell, me) + BLOCKING * cellWorth(board, size, win, cell, foe) }))
    .sort((a, b) => b.score - a.score)
}

// The value of the position for `me`, who is to move. Tries moves on `board`
// in place and takes them back.
function search(board: GomokuBoard, size: number, win: number, me: Stone, depth: number, alpha: number, beta: number): number {
  const foe: Stone = me === 1 ? 2 : 1
  const ranked = rankCells(board, size, win, me)
  if (ranked.length === 0) return 0
  if (ranked.some(({ cell }) => winsAt(board, size, win, cell, me))) return WIN + depth
  // A line the rival is about to finish leaves only the cells that stop it,
  // and two of those can't both be stopped.
  const threats = ranked.filter(({ cell }) => winsAt(board, size, win, cell, foe))
  if (threats.length > 1) return -(WIN + depth - 1)
  if (depth === 0 && threats.length === 0) return boardWorth(board, size, win, me)
  // A forced answer is no real choice, so it doesn't use up a step.
  const left = threats.length > 0 ? depth : depth - 1
  let best = Number.NEGATIVE_INFINITY
  for (const { cell } of threats.length > 0 ? threats : ranked.slice(0, SEARCH_WIDTH)) {
    board[cell] = me
    const score = -search(board, size, win, foe, left, -beta, -Math.max(alpha, best))
    board[cell] = 0
    best = Math.max(best, score)
    if (best >= beta) break
  }
  return best
}

// The cell the computer plays, or null when the board is full.
export function computerGomokuMove(
  board: GomokuBoard,
  player: Player,
  difficulty: Difficulty = 'chill',
  win: number = DEFAULT_WIN_LENGTH,
  random: () => number = Math.random,
): number | null {
  const options = legalMoves(board)
  if (options.length === 0) return null
  const size = sizeOfGomoku(board)
  // A fresh game opens in the middle.
  if (options.length === board.length) return Math.floor((size - 1) / 2) * (size + 1)

  const me = stoneOf(player)
  const foe = stoneOf(other(player))
  const winning = options.find((cell) => winsAt(board, size, win, cell, me))
  if (winning !== undefined) return winning
  const ranked = rankCells(board, size, win, me)
  const block = ranked.find(({ cell }) => winsAt(board, size, win, cell, foe))
  if (block) return block.cell

  if (difficulty === 'chill') {
    return pickRandom(ranked.filter(({ score }) => score >= ranked[0].score * CHILL_SLACK).map(({ cell }) => cell), random)
  }

  const trial = board.slice()
  let best = Number.NEGATIVE_INFINITY
  let bestCells: number[] = []
  for (const { cell } of ranked.slice(0, SEARCH_WIDTH + 2)) {
    trial[cell] = me
    // The window sits just below `best`, so equal moves still tie exactly.
    const score = -search(trial, size, win, foe, SEARCH_DEPTH - 1, Number.NEGATIVE_INFINITY, -(best - 1))
    trial[cell] = 0
    if (score > best) {
      best = score
      bestCells = [cell]
    } else if (score === best) bestCells.push(cell)
  }
  return pickRandom(bestCells, random)
}
