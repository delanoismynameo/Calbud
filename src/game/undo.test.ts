import { describe, it, expect } from 'vitest'
import { pushUndo, undoSteps, undoTo, UNDO_HISTORY_CAP } from './undo'

// Entries are pre-move snapshots; turnOf reads whose turn a snapshot is on.
// human = 0, computer = 1.
const turnOf = (s: number) => (s % 2 === 0 ? 0 : 1)

describe('pushUndo', () => {
  it('appends to a copy and never mutates the input', () => {
    const input = [0, 2]
    const next = pushUndo(input, 4)
    expect(next).toEqual([0, 2, 4])
    expect(input).toEqual([0, 2])
  })

  it('drops the oldest entries past the cap', () => {
    let history: number[] = []
    for (let i = 0; i < UNDO_HISTORY_CAP + 50; i++) history = pushUndo(history, i)
    expect(history.length).toBe(UNDO_HISTORY_CAP)
    expect(history[0]).toBe(50)
    expect(history[history.length - 1]).toBe(UNDO_HISTORY_CAP + 49)
  })

  it('honours a smaller custom cap', () => {
    let history: number[] = []
    for (let i = 0; i < 5; i++) history = pushUndo(history, i, 3)
    expect(history).toEqual([2, 3, 4])
  })
})

describe('undoTo', () => {
  it('returns null on an empty history', () => {
    expect(undoTo([], turnOf, 0)).toBeNull()
  })

  it('steps back over the computer move to the human turn state', () => {
    // s0: human to move; s1: computer to move (its pre-move state).
    const history = [0, 1]
    expect(undoTo(history, turnOf, 0)).toBe(0)
  })

  it('returns the human-turn entry directly when the last move was the human own', () => {
    // s0: computer to move; s1: human to move (after the computer's move).
    const history = [1, 0]
    expect(undoTo(history, turnOf, 0)).toBe(0)
  })

  it('returns null when the only entry is a computer-turn state', () => {
    // The computer has not moved yet; there is no human move to take back.
    expect(undoTo([1], turnOf, 0)).toBeNull()
  })

  it('steps back one human move at a time through extra turns', () => {
    // Mancala extra turns: consecutive human-turn snapshots.
    const history = [1, 2, 4]
    expect(undoTo(history, turnOf, 0)).toBe(4)
    expect(undoTo([1, 2], turnOf, 0)).toBe(2)
  })

  it('steps back over a run of computer extra turns to the human move', () => {
    // s0: human to move; s1 and s3: computer to move (its move earned an
    // extra turn). One undo takes the whole run — and the human move — back.
    const history = [0, 1, 3]
    expect(undoTo(history, turnOf, 0)).toBe(0)
    expect(undoSteps(history, turnOf, 0)).toBe(3)
  })

  it('returns null when the history is only computer-turn entries', () => {
    // The computer started and took an extra turn; the human never moved.
    expect(undoTo([1, 3], turnOf, 0)).toBeNull()
  })

  it('never mutates the history', () => {
    const history = [0, 2, 4]
    const frozen = [...history]
    undoTo(history, turnOf, 0)
    expect(history).toEqual(frozen)
  })
})

describe('undoSteps', () => {
  it('is 0 on an empty history or a lone computer-turn entry', () => {
    expect(undoSteps([], turnOf, 0)).toBe(0)
    expect(undoSteps([1], turnOf, 0)).toBe(0)
  })

  it('is 1 when the last entry is the human turn', () => {
    expect(undoSteps([1, 0], turnOf, 0)).toBe(1)
    expect(undoSteps([0, 2, 4], turnOf, 0)).toBe(1)
  })

  it('is 2 when the computer answered the human move', () => {
    expect(undoSteps([0, 1], turnOf, 0)).toBe(2)
  })

  it('is 0 when only computer moves are recorded', () => {
    expect(undoSteps([1, 3], turnOf, 0)).toBe(0)
  })

  it('agrees with undoTo: the returned state sits at length - steps', () => {
    const histories = [[], [1], [0], [0, 2], [1, 0], [1, 2], [0, 1, 3], [0, 2, 4], [1, 3]]
    for (const history of histories) {
      const steps = undoSteps(history, turnOf, 0)
      const state = undoTo(history, turnOf, 0)
      if (steps === 0) expect(state).toBeNull()
      else {
        expect(state).not.toBeNull()
        expect(history[history.length - steps]).toBe(state)
      }
    }
  })
})