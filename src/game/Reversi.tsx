import { cellToCoord, legalMoves, other, reversiScores, sizeOfReversi, type Player } from './reversiRules'
import { REVERSI } from './reversiMatch'
import { MatchScreen } from './MatchScreen'
import { OptionButtons } from './OptionButtons'
import { SquareBoard } from './SquareBoard'
import { useMatch, type MatchProps } from './useMatch'

// Reversi's (Othello's) board. The match around it (turns, wins, the
// computer, undo) is useMatch and MatchScreen, shared with the other board
// games.

// The two disc colors: the side that started the game (started_by) plays
// black, the other side plays white — like a real board, the colors swap
// from game to game so nobody starts twice in a row.
const BLACK_DISC = '#1c1917'
const WHITE_DISC = '#fdf6ec'

// Which color a player index plays this game: the starting side is black.
const discColor = (player: Player, startedBy: Player): string =>
  player === startedBy ? BLACK_DISC : WHITE_DISC

export default function Reversi(props: MatchProps) {
  const match = useMatch(REVERSI, props)
  const { me, partner, view, myPlayer, myTurn, rivalName, options, difficulty, play } = match
  // The cells this phone may tap right now: its legal moves, its turn.
  const legalCells = new Set(view && myTurn ? legalMoves(view.board, myPlayer) : [])
  const scores = view ? reversiScores(view.board) : null
  const size = view ? sizeOfReversi(view.board) : 8

  // What just happened, from the row's last move: your move and the
  // opponent's move read the same. A fresh game shows the goal instead.
  const actionLine = (() => {
    const move = view?.lastMove ?? null
    if (!move) return view?.rules === 'fewest' ? 'Fewest discs at the end wins' : 'Trap discs between two of yours to flip them'
    if (move.passed) {
      return move.player === myPlayer
        ? `${rivalName} has no move — you go again`
        : `You have no move — ${rivalName} goes again`
    }
    const who = move.player === myPlayer ? 'You' : rivalName
    return `${who} played ${cellToCoord(move.cell, size).toUpperCase()}, flipped ${move.flips}`
  })()

  const pickers = (
    <>
      <OptionButtons
        label="Board"
        value={options.shown.size}
        options={[{ value: 6, label: '6 × 6' }, { value: 8, label: '8 × 8' }, { value: 10, label: '10 × 10' }]}
        onPick={(size) => { options.pick({ ...options.shown, size }) }}
        disabled={options.locked}
      />
      <OptionButtons
        label="Mode"
        value={options.shown.rules}
        options={[{ value: 'most', label: 'Most discs' }, { value: 'fewest', label: 'Fewest discs' }]}
        onPick={(rules) => { options.pick({ ...options.shown, rules }) }}
        disabled={options.locked}
        hint={[options.shown.rules === 'fewest' ? 'Fewest discs wins, so try not to flip.' : 'Most discs wins when nobody can move.', options.hint].filter(Boolean).join(' ')}
      />
    </>
  )

  return (
    <MatchScreen
      match={match}
      onBack={props.onBack}
      title="Reversi"
      about={{
        computer: 'A quick game of Reversi against the computer. Trap discs between two of yours to flip them. Wins here stay on this device and never count toward the household tallies.',
        partner: `Play Reversi with ${partner.display_name}. Trap discs between two of yours to flip them. Every move syncs to their phone right away.`,
      }}
      note="A player with no legal move passes."
      difficultyNote={options.shown.rules === 'fewest'
        ? difficulty === 'chill' ? 'Plays the move that flips the fewest discs.' : 'Flips little and leaves the corners to you.'
        : difficulty === 'chill' ? 'Plays the move that flips the most discs.' : 'Grabs corners and steers away from the squares that feed them.'}
      pickers={pickers}>
      {view && (
        <div className="max-w-sm mx-auto mancala-board rounded-3xl p-2 space-y-2">
          <SquareBoard size={size} gap={size === 10 ? 3 : 4}>
            {view.board.map((cellValue, cell) => {
              const isLegal = myTurn && legalCells.has(cell)
              const isLast = view.lastMove !== null && view.lastMove.cell === cell
              const discPlayer: Player | null = cellValue === 1 ? 0 : cellValue === 2 ? 1 : null
              const label = discPlayer === null
                ? `${cellToCoord(cell, size).toUpperCase()}, ${isLegal ? 'legal move' : 'empty'}`
                : `${cellToCoord(cell, size).toUpperCase()}, ${discPlayer === myPlayer ? 'your disc' : 'their disc'}`
              return (
                <button
                  key={cell}
                  type="button"
                  disabled={!isLegal}
                  onClick={() => { void play(cell) }}
                  aria-label={label}
                  className={`relative min-w-0 min-h-0 rounded-md bg-c4-hole ${isLegal ? 'reversi-ready' : ''}`}>
                  {discPlayer !== null && (
                    <span
                      className={`absolute inset-[10%] rounded-full c4-disc ${isLast ? 'reversi-last c4-drop' : ''}`}
                      style={{ backgroundColor: discColor(discPlayer, view.startedBy) }}
                    />
                  )}
                </button>
              )
            })}
          </SquareBoard>
          <div className="bg-mancala-hole rounded-2xl px-3 py-2 space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-bold text-white truncate min-w-0">
                {me.display_name} <span className="text-lg font-extrabold tabular-nums">{scores ? scores[myPlayer] : 0}</span>
              </p>
              <p className="text-sm font-bold text-white truncate min-w-0 text-right">
                {rivalName} <span className="text-lg font-extrabold tabular-nums">{scores ? scores[other(myPlayer)] : 0}</span>
              </p>
            </div>
            <p className="text-center text-xs text-white/80">{actionLine}</p>
          </div>
        </div>
      )}
    </MatchScreen>
  )
}
