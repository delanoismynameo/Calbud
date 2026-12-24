// The computer opponent for Dots and Boxes, at two levels. "Chill" grabs any
// square it can take and otherwise plays safe when it can spot a safe line.
// "Savy" does the same but never hands a square over when it has a choice:
// a move that would leave a square with three sides is an "opening" — the
// opponent takes it and starts a chain — so Savy picks among the lines that
// open nothing, and when every line opens something (the endgame), it opens
// the smallest one. In the "fewest" game both levels avoid taking squares, and
// Savy tries to run you out of lines that don't. Kept apart from the screen so
// it can be tested.

import {
  boxesOfLine,
  isLineLegal,
  linesOfBox,
  sizeOfDots,
  type DotsRules,
  type DotsState,
} from './dotsRules'
import type { Difficulty } from './difficulty'

// The unclaimed lines, in board order.
function emptyLines(state: DotsState): number[] {
  const lines: number[] = []
  for (let line = 0; line < state.lines.length; line++) {
    if (isLineLegal(state, line)) lines.push(line)
  }
  return lines
}

// How many sides a square would have after `line` is claimed.
function sidesAfter(state: DotsState, box: number, line: number): number {
  // Only called for squares the line touches, so the line adds one.
  return linesOfBox(box, sizeOfDots(state)).filter((l) => state.lines[l] !== 0).length + 1
}

// The lines that would take a square right now.
function capturingLines(state: DotsState): number[] {
  return emptyLines(state).filter((line) =>
    boxesOfLine(line, sizeOfDots(state)).some((box) => sidesAfter(state, box, line) === 4),
  )
}

// The lines that would NOT leave a square with three sides for the opponent.
function safeLines(state: DotsState): number[] {
  return emptyLines(state).filter((line) =>
    boxesOfLine(line, sizeOfDots(state)).every((box) => sidesAfter(state, box, line) < 3),
  )
}

// How many squares a move would hand the opponent (its openings).
function openingsGiven(state: DotsState, line: number): number {
  return boxesOfLine(line, sizeOfDots(state)).filter((box) => sidesAfter(state, box, line) === 3).length
}

// Picks at random among `candidates`; kept separate so the tie-break reads
// like the other games' computer picks.
function pickRandom(candidates: number[]): number {
  return candidates[Math.floor(Math.random() * candidates.length)] ?? candidates[0]
}

// How many quiet lines Savy can still count to the end in an instant.
const COUNT_AHEAD = 11

// The unclaimed lines that take no square.
function quietLines(state: DotsState): number[] {
  const taking = new Set(capturingLines(state))
  return emptyLines(state).filter((line) => !taking.has(line))
}

const withLine = (state: DotsState, line: number): DotsState => {
  const lines = state.lines.slice()
  lines[line] = 1
  return { ...state, lines }
}

// True when the side to move can make the other one run out of quiet lines.
function outlasts(state: DotsState, seen: Map<string, boolean>): boolean {
  const key = state.lines.join('')
  const known = seen.get(key)
  if (known !== undefined) return known
  const result = quietLines(state).some((line) => !outlasts(withLine(state, line), seen))
  seen.set(key, result)
  return result
}

// The "fewest" game: claim a line that takes nothing while there is one.
// Whoever runs out of those has to take square after square, so near the end
// Savy counts ahead and leaves you the last one.
function avoidingLine(state: DotsState, options: number[], difficulty: Difficulty): number {
  const quiet = quietLines(state)
  if (quiet.length === 0) return pickRandom(options)
  if (difficulty === 'savy' && quiet.length <= COUNT_AHEAD) {
    const seen = new Map<string, boolean>()
    const good = quiet.filter((line) => !outlasts(withLine(state, line), seen))
    if (good.length > 0) return pickRandom(good)
  }
  return pickRandom(quiet)
}

// The line the computer claims, or null when the board is full. The screen
// calls it again after every capture, so a chain of squares is taken one
// move at a time, exactly like a player going again.
export function computerDotsLine(
  state: DotsState,
  difficulty: Difficulty = 'chill',
  rules: DotsRules = 'most',
): number | null {
  const options = emptyLines(state)
  if (options.length === 0) return null
  if (rules === 'fewest') return avoidingLine(state, options, difficulty)
  // A square on the table is always taken first, at both levels.
  const captures = capturingLines(state)
  if (captures.length > 0) return pickRandom(captures)
  const safe = safeLines(state)
  if (difficulty === 'savy') {
    if (safe.length > 0) return pickRandom(safe)
    // Everything opens something: give away the fewest squares possible.
    let fewest = Number.POSITIVE_INFINITY
    let best: number[] = []
    for (const line of options) {
      const openings = openingsGiven(state, line)
      if (openings < fewest) {
        fewest = openings
        best = [line]
      } else if (openings === fewest) {
        best.push(line)
      }
    }
    return pickRandom(best)
  }
  // Chill: plays safe when it can see a safe line, and otherwise wanders.
  return pickRandom(safe.length > 0 ? safe : options)
}
