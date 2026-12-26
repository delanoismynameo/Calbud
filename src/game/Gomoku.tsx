import { cellToCoord, DEFAULT_WIN_LENGTH, gomokuScores, legalMoves, other, sizeOfGomoku, winningLine, type Player } from './gomokuRules'
import { GOMOKU } from './gomokuMatch'
import { MatchScreen } from './MatchScreen'
import { OptionButtons } from './OptionButtons'
import { ScoreStrip } from './ScoreStrip'
import { SquareBoard } from './SquareBoard'
import { useMatch, type MatchProps } from './useMatch'

// Gomoku's board. The match around it (turns, wins, the computer, undo) is
// useMatch and MatchScreen, shared with the other board games.

// The two stone colors: the side that started the game (started_by) plays
// dark, the other side plays light — like a real Gomoku set.
const DARK_STONE = 'bg-stone-dark'
const LIGHT_STONE = 'bg-game-dot'

// Which color a stone plays this game: the starting side plays dark.
const stoneClass = (player: Player, startedBy: Player): string =>
  player === startedBy ? DARK_STONE : LIGHT_STONE

export default function Gomoku(props: MatchProps) {
  const match = useMatch(GOMOKU, props)
  const { me, partner, view, myPlayer, myTurn, rivalName, options, difficulty, play } = match
  // The cells this phone may tap right now: its legal moves, its turn.
  const legalCells = new Set(view && myTurn ? legalMoves(view.board) : [])
  const scores = view ? gomokuScores(view.board) : null
  const size = view ? sizeOfGomoku(view.board) : 10
  const winLine = new Set(view?.status === 'finished' && view.lastMove ? winningLine(view.board, view.lastMove.cell, view.win) : [])

  // What just happened, from the row's last move: your move and the
  // opponent's move read the same. A fresh game shows the goal instead.
  const actionLine = (() => {
    const move = view?.lastMove ?? null
    if (!move) return `First to ${view?.win ?? DEFAULT_WIN_LENGTH} in a row wins`
    const who = move.player === myPlayer ? 'You' : rivalName
    return `${who} played ${cellToCoord(move.cell, size)}`
  })()

  const pickers = (
    <>
      <OptionButtons
        label="Board"
        value={options.shown.size}
        options={[{ value: 10, label: '10 × 10' }, { value: 13, label: '13 × 13' }]}
        onPick={(size) => { options.pick({ ...options.shown, size }) }}
        disabled={options.locked}
      />
      <OptionButtons
        label="To win"
        value={options.shown.win}
        options={[{ value: 4, label: '4 in a row' }, { value: 5, label: '5 in a row' }, { value: 6, label: '6 in a row' }]}
        onPick={(win) => { options.pick({ ...options.shown, win }) }}
        disabled={options.locked}
        hint={options.hint}
      />
    </>
  )

  return (
    <MatchScreen
      match={match}
      onBack={props.onBack}
      title="Gomoku"
      about={{
        computer: 'A quick game of Gomoku against the computer. Line up your stones in a row, straight or diagonal, before it does. Wins here stay on this device and never count toward the household tallies.',
        partner: `Play Gomoku with ${partner.display_name}. Line up your stones in a row, straight or diagonal, to win. Every move syncs to their phone right away.`,
      }}
      note="A full board without a line is a draw."
      difficultyNote={difficulty === 'chill'
        ? 'Builds its own lines and blocks yours, but only looks at the board as it stands.'
        : 'Reads several moves ahead and sets up double threats.'}
      pickers={pickers}>
      {view && (
        <div className="max-w-sm mx-auto mancala-board rounded-3xl p-2 space-y-2">
          <SquareBoard size={size} gap={size === 10 ? 3 : 2}>
            {view.board.map((cellValue, cell) => {
              const isLegal = myTurn && legalCells.has(cell)
              const isLast = view.lastMove !== null && view.lastMove.cell === cell
              const stonePlayer: Player | null = cellValue === 1 ? 0 : cellValue === 2 ? 1 : null
              const label = stonePlayer === null
                ? `${cellToCoord(cell, size).toUpperCase()}, ${isLegal ? 'legal move' : 'empty'}`
                : `${cellToCoord(cell, size).toUpperCase()}, ${stonePlayer === myPlayer ? 'your stone' : 'their stone'}`
              return (
                <button
                  key={cell}
                  type="button"
                  disabled={!isLegal}
                  onClick={() => { void play(cell) }}
                  aria-label={label}
                  className={`relative min-w-0 min-h-0 rounded-[3px] bg-c4-hole ${isLegal ? 'reversi-ready' : ''}`}>
                  {stonePlayer !== null && (
                    <span
                      className={`absolute inset-[10%] rounded-full c4-disc ${stoneClass(stonePlayer, view.startedBy)} ${winLine.has(cell) ? 'reversi-last' : ''} ${isLast ? 'reversi-last c4-drop' : ''}`}
                    />
                  )}
                </button>
              )
            })}
          </SquareBoard>
          <ScoreStrip
            sides={[
              { name: me.display_name, score: scores ? scores[myPlayer] : 0, mark: <span className={`w-3 h-3 rounded-full c4-disc ${stoneClass(myPlayer, view.startedBy)}`} /> },
              { name: rivalName, score: scores ? scores[other(myPlayer)] : 0, mark: <span className={`w-3 h-3 rounded-full c4-disc ${stoneClass(other(myPlayer), view.startedBy)}`} /> },
            ]}
            line={actionLine}
          />
        </div>
      )}
    </MatchScreen>
  )
}
