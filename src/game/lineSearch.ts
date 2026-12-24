// Shared by the Gomoku and Tic Tac Toe computers: which straight runs of
// `win` cells exist on a size x size board, and how promising they look.
// Cells are 0 (empty), 1 or 2.

export type Stone = 1 | 2
type Cells = readonly number[]

interface Lines {
  all: number[][]
  through: number[][][]
}

const cache = new Map<string, Lines>()

export function linesOf(size: number, win: number): Lines {
  const key = `${size}/${win}`
  const known = cache.get(key)
  if (known) return known
  const all: number[][] = []
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
        const endRow = row + dr * (win - 1)
        const endCol = col + dc * (win - 1)
        if (endRow >= size || endCol >= size || endCol < 0) continue
        all.push(Array.from({ length: win }, (_, i) => (row + dr * i) * size + col + dc * i))
      }
    }
  }
  const through = Array.from({ length: size * size }, (_, cell) => all.filter((line) => line.includes(cell)))
  const lines = { all, through }
  cache.set(key, lines)
  return lines
}

// What a run holding `count` stones of one side, and none of the other, is
// worth. Each extra stone counts for much more than several shorter runs.
const worth = (count: number): number => (count === 0 ? 0 : 8 ** (count - 1))

const winFor = (line: number[], board: Cells, stone: Stone): boolean => line.every((cell) => board[cell] === stone)

export const winsAt = (board: Cells, size: number, win: number, cell: number, stone: Stone): boolean =>
  linesOf(size, win).through[cell].some((line) => line.every((c) => c === cell || board[c] === stone))

export const findLine = (board: Cells, size: number, win: number, stone: Stone): number[] | null =>
  linesOf(size, win).all.find((line) => winFor(line, board, stone)) ?? null

// How much `stone` gains by playing the empty `cell`.
export function cellWorth(board: Cells, size: number, win: number, cell: number, stone: Stone): number {
  let total = 0
  for (const line of linesOf(size, win).through[cell]) {
    let mine = 0
    let blocked = false
    for (const c of line) {
      if (board[c] === stone) mine++
      else if (board[c] !== 0) { blocked = true; break }
    }
    if (!blocked) total += worth(mine + 1)
  }
  return total
}

// How good the whole board looks for `stone`, who is to move: its open runs
// minus the rival's. Its own count for more, because it can add to them first.
const TO_MOVE = 3

export function boardWorth(board: Cells, size: number, win: number, stone: Stone): number {
  let total = 0
  for (const line of linesOf(size, win).all) {
    let mine = 0
    let theirs = 0
    for (const c of line) {
      if (board[c] === stone) mine++
      else if (board[c] !== 0) theirs++
      if (mine > 0 && theirs > 0) break
    }
    if (theirs === 0) total += TO_MOVE * worth(mine)
    else if (mine === 0) total -= worth(theirs)
  }
  return total
}
