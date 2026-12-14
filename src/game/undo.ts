// Snapshot-based undo for the "vs computer" mini games. Before every move
// (the human's and the computer's) the screen pushes the state it is about
// to change; undo steps back to the last state where it was the human's
// turn, so one tap takes back the computer's answer to your last move.
// The games keep these snapshots in their localStorage saves; nothing here
// knows about Connect Four or Mancala.

/** The default number of snapshots kept: enough to undo the whole endgame
    of the biggest board, small enough to stay cheap in localStorage. */
export const UNDO_HISTORY_CAP = 100

/** Appends `state` to a COPY of `history` (the input is never mutated) and
    drops the oldest entries when the cap is exceeded, so the result is at
    most `cap` long. */
export function pushUndo<S>(history: S[], state: S, cap: number = UNDO_HISTORY_CAP): S[] {
  const next = [...history, state]
  return next.length > cap ? next.slice(next.length - cap) : next
}

/** The index undoTo would return, or -1 when there is nothing to undo.
    Entries are pre-move snapshots, newest last. The last entry is the state
    just before the most recent move. Computer-turn entries are stepped over
    (the computer's answer to the human's move, or a run of its extra turns)
    until a human-turn state is found; a lone run of computer moves has no
    human move to take back. */
function undoIndex<S>(history: S[], turnOf: (state: S) => number, human: number): number {
  if (history.length === 0) return -1
  let idx = history.length - 1
  if (turnOf(history[idx]) !== human) {
    idx -= 1
    while (idx >= 0 && turnOf(history[idx]) !== human) idx -= 1
  }
  return idx
}

/** The state to undo TO, or null when there is nothing to undo. The state is
    returned by reference from `history`; the caller slices its history to
    `history.slice(0, history.length - undoSteps(...))` alongside it. Never
    mutates. */
export function undoTo<S>(history: S[], turnOf: (state: S) => number, human: number): S | null {
  const idx = undoIndex(history, turnOf, human)
  return idx < 0 ? null : history[idx]
}

/** How many snapshot entries an undo consumes (the entries at and after the
    returned state are dropped), or 0 when there is nothing to undo. */
export function undoSteps<S>(history: S[], turnOf: (state: S) => number, human: number): number {
  const idx = undoIndex(history, turnOf, human)
  return idx < 0 ? 0 : history.length - idx
}