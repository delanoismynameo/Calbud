import { cellToCoord, findTicTacToeWinLine, other, sizeOfTicTacToe, ticTacToeScores, vanishingCell, winLengthOf } from './ticTacToeRules'
import { TIC_TAC_TOE } from './ticTacToeMatch'
import { MatchScreen } from './MatchScreen'
import { OptionButtons } from './OptionButtons'
import { ScoreStrip } from './ScoreStrip'
import { SquareBoard } from './SquareBoard'
import { useMatch, type MatchProps } from './useMatch'

// Tic Tac Toe's board. The match around it (turns, wins, the computer, undo)
// is useMatch and MatchScreen, shared with the other board games.

export default function TicTacToe(props: MatchProps) {
  const match = useMatch(TIC_TAC_TOE, props)
  const { me, partner, view, myPlayer, myTurn, rivalName, options, difficulty, play } = match
  const scores = view ? ticTacToeScores(view.board) : null
  const size = view ? sizeOfTicTacToe(view.board) : 3
  // The mark that goes when the side to move places its next one.
  const leaving = view?.status === 'playing' ? vanishingCell(view, view.turn) : null
  const winLine = view && view.status === 'finished' && view.winner !== null
    ? findTicTacToeWinLine(view.board, view.winner)
    : null

  const actionLine = (() => {
    const move = view?.lastMove ?? null
    if (!move) return `First to ${winLengthOf(size)} in a row wins`
    const who = move.player === myPlayer ? 'You' : rivalName
    if (view?.status === 'finished') {
      return view.winner === null ? `${who} played ${cellToCoord(move.cell, size)} — it's a draw` : `${who} played ${cellToCoord(move.cell, size)} and won`
    }
    return `${who} played ${cellToCoord(move.cell, size)}`
  })()

  const pickers = (
    <>
      <OptionButtons
        label="Board"
        value={options.shown.size}
        options={[{ value: 3, label: '3 × 3' }, { value: 4, label: '4 × 4' }, { value: 5, label: '5 × 5' }]}
        onPick={(size) => { options.pick({ ...options.shown, size }) }}
        disabled={options.locked}
      />
      <OptionButtons
        label="Mode"
        value={options.shown.rules}
        options={[{ value: 'classic', label: 'Classic' }, { value: 'vanishing', label: 'Vanishing' }]}
        onPick={(rules) => { options.pick({ ...options.shown, rules }) }}
        disabled={options.locked}
        hint={[options.shown.rules === 'vanishing' ? `You each keep ${winLengthOf(options.shown.size)} marks. Your next one takes your oldest away.` : `${winLengthOf(options.shown.size)} in a row wins.`, options.hint].filter(Boolean).join(' ')}
      />
    </>
  )

  return (
    <MatchScreen
      match={match}
      onBack={props.onBack}
      title="Tic Tac Toe"
      longTitle
      about={{
        computer: 'A quick game of Tic Tac Toe against the computer. Wins here stay on this device.',
        partner: `Play Tic Tac Toe with ${partner.display_name}. Every move syncs to their phone right away.`,
      }}
      note="The starting side alternates between rematches."
      difficultyNote={difficulty === 'chill'
        ? 'Takes wins, blocks immediate losses, and otherwise plays casually.'
        : 'Reads several moves ahead. On the 3 × 3 board it never loses a classic game.'}
      pickers={pickers}>
      {view && (
        <div className="max-w-sm mx-auto mancala-board rounded-3xl p-3 space-y-3">
          <SquareBoard size={size} gap={size === 3 ? 8 : 6}>
            {view.board.map((cellValue, cell) => {
              const playable = myTurn && cellValue === 0
              const isLast = view.lastMove?.cell === cell
              const isWinning = winLine?.includes(cell) ?? false
              const label = cellValue === 0
                ? `${cellToCoord(cell, size)}, ${playable ? 'your move' : 'empty'}`
                : `${cellToCoord(cell, size)}, ${cellValue === (myPlayer === 0 ? 1 : 2) ? 'your mark' : 'their mark'}${leaving === cell ? ', leaves next' : ''}`
              return (
                <button
                  key={cell}
                  type="button"
                  disabled={!playable}
                  onClick={() => { void play(cell) }}
                  aria-label={label}
                  className={`relative min-w-0 min-h-0 rounded-xl bg-c4-hole font-extrabold ${size === 3 ? 'text-5xl' : size === 4 ? 'text-4xl' : 'text-3xl'} ${playable ? 'reversi-ready' : ''} ${isWinning ? 'c4-win' : ''} ${isLast && !isWinning ? 'reversi-last' : ''}`}>
                  {cellValue !== 0 && (
                    <span aria-hidden="true" className={`absolute inset-0 flex items-center justify-center leading-none text-white ${leaving === cell ? 'opacity-40' : ''}`}>
                      <span className="tic-tac-toe-drop">{cellValue === 1 ? 'X' : 'O'}</span>
                    </span>
                  )}
                </button>
              )
            })}
          </SquareBoard>
          <ScoreStrip
            sides={[
              { name: me.display_name, score: scores ? scores[myPlayer] : 0, mark: myPlayer === 0 ? 'X' : 'O' },
              { name: rivalName, score: scores ? scores[other(myPlayer)] : 0, mark: other(myPlayer) === 0 ? 'X' : 'O' },
            ]}
            line={actionLine}
          />
        </div>
      )}
    </MatchScreen>
  )
}
