import type { Difficulty } from './difficulty'
import {
  GO_COLS,
  other,
  legalMoves,
  winningLine,
  WIN_LENGTH,
  gomokuGameOver,
  type GomokuBoard,
  type GomokuCell,
  type Player,
} from './gomokuRules'

// The computer opponent for Gomoku, at two levels. "Chill" plays the most
// open stone: the one with the most empty neighbours on the next row, so it
// grows a wide net and blocks anything that comes. "Savy" plays one move
// further: it takes the winning stone when it can, blocks a stone that would
// win for the opponent, and otherwise scores by how alive the board gets for
// itself after the opponent's best reply. Kept apart from the screen so it can
// be tested.

// The stone a player would place, so a helper can treat the mover and the
// opponent by index without the screen knowing the colours.
const stone = (player: Player): GomokuCell => (player === 0 ? 1 : 2)

const rowCol = (cell: number): [number, number] => [Math.floor(cell / GO_COLS), cell % GO_COLS]

const inBounds = (r: number, c: number): boolean => r >= 0 && r < GO_COLS && c >= 0 && c < GO_COLS

// Places `player`'s stone at `cell` and says whether that move makes a line of
// five. This is exactly what the rules call a win, so the computer never has
// to guess — it reads the already-placed board.
function playsFive(board: GomokuBoard, cell: number, player: GomokuCell): boolean {
  if (board[cell] !== 0) return false
  const board2 = board.slice()
  board2[cell] = player
  return winningLine(board2, cell).length >= WIN_LENGTH
}

// The number of empty spaces around `cell`, out of up to eight. A stone on the
// edge has fewer, so this keeps edges from looking as open as the middle.
function openness(board: GomokuBoard, cell: number): number {
  const [r, c] = rowCol(cell)
  let open = 0
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue
      const rr = r + dr
      const cc = c + dc
      if (inBounds(rr, cc) && board[rr * GO_COLS + cc] === 0) open++
    }
  }
  return open
}

// How alive `cell` is for `player`: how many of its stones already lie along
// each of the four directions. Bigger means a longer run is nearby.
function activity(board: GomokuBoard, cell: number, p: GomokuCell): number {
  const [r, c] = rowCol(cell)
  let busy = 0
  const lines: ReadonlyArray<readonly [number, number]> = [
    [0, 1],
    [1, 0],
    [1, 1],
    [1, -1],
  ]
  for (const [dr, dc] of lines) {
    for (let s = 1; s < GO_COLS; s++) {
      const rr = r + dr * s
      const cc = c + dc * s
      if (!inBounds(rr, cc) || board[rr * GO_COLS + cc] !== p) break
      busy++
    }
    for (let s = 1; s < GO_COLS; s++) {
      const rr = r - dr * s
      const cc = c - dc * s
      if (!inBounds(rr, cc) || board[rr * GO_COLS + cc] !== p) break
      busy++
    }
  }
  return busy
}

// How far `cell` is, in grid steps, from the centre stone (e5, cell 44). Used
// only as the final tie-break, so a first move on an empty board is the centre
// rather than a random edge.
function cellToCentre(cell: number): number {
  const [r, c] = rowCol(cell)
  return Math.abs(r - 4) + Math.abs(c - 5)
}

// Picks at random among `candidates`; kept separate so the tie-break reads
// like the other games' computer picks.
function pickRandom(candidates: number[]): number {
  return candidates[Math.floor(Math.random() * candidates.length)] ?? candidates[0]
}

// A tie among the best-scoring cells resolves to one of them at random. When
// the loop left nothing behind (every option tied at the worst score, as on a
// fresh board) the final tie-break is the stone nearest the centre — so a game
// opens on e5.
function pickBetween(bestCells: number[], options: number[]): number {
  if (bestCells.length > 0) return pickRandom(bestCells)
  let best = Number.POSITIVE_INFINITY
  let bestCells2: number[] = []
  for (const cell of options) {
    const key = cellToCentre(cell)
    if (key < best) {
      best = key
      bestCells2 = [cell]
    } else if (key === best) {
      bestCells2.push(cell)
    }
  }
  return pickRandom(bestCells2.length > 0 ? bestCells2 : options)
}

// The cell the computer plays, or null when it has no legal move.
export function computerGomokuMove(
  board: GomokuBoard,
  player: Player,
  difficulty: Difficulty = 'chill',
): number | null {
  const options = legalMoves(board, player)
  if (options.length === 0) return null
  // A fresh game opens on e5 — the single most open cell, so the first move
  // is never a random edge. Empty boards are decided before the scoring loop.
  if (options.length === GO_COLS * GO_COLS) return 44
  const me = stone(player)
  const foe = stone(other(player))

  // Both levels take an immediate win and block an immediate loss: the
  // friendly level still has to notice a line of four, or it loses the moment
  // a newcomer plays it. The two only differ in the quiet moves.
  for (const cell of options) {
    if (playsFive(board, cell, me)) return cell
  }
  for (const cell of options) {
    if (playsFive(board, cell, foe)) return cell
  }

  if (difficulty === 'savy') {
    // Otherwise play the stone that scores best for us after the opponent's
    // best reply: our activity grows, and the opponent's chances shrink.
    let best = Number.NEGATIVE_INFINITY
    let bestCells: number[] = []
    for (const cell of options) {
      const next = board.slice() as GomokuCell[]
      next[cell] = me
      const oppOptions = gomokuGameOver(next) ? [] : legalMoves(next, other(player))
      let oppBest = Number.NEGATIVE_INFINITY
      for (const oppCell of oppOptions) {
        oppBest = Math.max(oppBest, activity(next, oppCell, foe))
      }
      const score = activity(next, cell, me) - oppBest
      if (score > best) {
        best = score
        bestCells = [cell]
      } else if (score === best) {
        bestCells.push(cell)
      }
    }
    return pickBetween(bestCells, options)
  }

  // Chill: the busiest open stone — the most neighbours of any kind, with
  // activity as a tie-breaker so it still grows lines, not just crowds.
  let best = Number.NEGATIVE_INFINITY
  let bestCells: number[] = []
  for (const cell of options) {
    const score = openness(board, cell) + 0.01 * activity(board, cell, me)
    if (score > best) {
      best = score
      bestCells = [cell]
    } else if (score === best) {
      bestCells.push(cell)
    }
  }
  return pickBetween(bestCells, options)
}
