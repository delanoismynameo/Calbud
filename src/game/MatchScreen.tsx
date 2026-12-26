import type { ReactNode } from 'react'
import { GameChip } from './GameChip'
import GameResult from './GameResult'
import { gameOutcome, tallyLine } from './gameOutcome'
import { other } from './match'
import { PartnerOfflinePill, usePartnerOnline } from './presence'
import { ResignButton } from './ResignButton'
import { AlertsSection, useTurnAlerts } from './turnAlerts'
import type { Match } from './useMatch'

interface Props {
  match: Match
  onBack: () => void
  title: string
  // A smaller heading on phones, for a title that doesn't fit beside the chips.
  longTitle?: boolean
  // The start card: what the game is, and a rule to know before starting.
  about: { computer: string; partner: string }
  note: string
  // What the picked difficulty means in this game.
  difficultyNote: string
  // The board and mode pickers.
  pickers: ReactNode
  // The board with its score strip. Only drawn when there is a game.
  children: ReactNode
}

const PANEL = 'max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4'

function GiveUp({ match }: { match: Match }) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold text-ink">Give up</p>
      <ResignButton rivalName={match.rivalName} disabled={match.busy} onResign={() => { void match.resign() }} />
    </div>
  )
}

// My card, the status pill, their card. The side to move gets the gold ring.
function PlayerCards({ match, online }: { match: Match; online: boolean }) {
  const { view, me, myPlayer, rivalName, vsComputer, pulsing, clearPulse } = match
  if (!view) return null
  const playing = view.status === 'playing'
  const statusText = !playing
    ? view.winner === null
      ? "It's a draw"
      : view.winner === myPlayer ? 'You win!' : `${rivalName} wins!`
    : view.turn === myPlayer
      ? 'Your turn'
      : vsComputer ? 'Computer is thinking…' : `${rivalName}'s turn`
  return (
    <div className="max-w-sm mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
      {[myPlayer, other(myPlayer)].map((player, idx) => {
        const wins = player === 0 ? view.wins_one : view.wins_two
        const name = player === myPlayer ? me.display_name : rivalName
        return (
          <div key={player} className="contents">
            {idx === 1 && (
              <>
                <span
                  onAnimationEnd={clearPulse}
                  className={`justify-self-center whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-bold shadow-card bg-game-accent text-white ${pulsing ? 'c4-turn-pulse' : ''}`}>
                  {statusText}
                </span>
                <span aria-live="polite" className="sr-only">{statusText}</span>
              </>
            )}
            <div className={`min-w-0 bg-card rounded-2xl shadow-card p-1.5 ${playing && view.turn === player ? 'ring-2 ring-c4-gold' : ''}`}>
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-bold text-ink truncate min-w-0">{name}</p>
                {player !== myPlayer && online && (
                  <span aria-label={`${name} is online`} className="shrink-0 w-2.5 h-2.5 rounded-full bg-ring ring-1 ring-ink" />
                )}
              </div>
              <p className="text-lg font-extrabold text-ink leading-none">
                {wins} <span className="text-xs font-semibold text-muted">wins</span>
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}

// Everything around the board that the match games share: the top bar, the
// start card, the player cards, the options, the buttons and the end screen.
export function MatchScreen({ match, onBack, title, longTitle = false, about, note, difficultyNote, pickers, children }: Props) {
  const { me, view, vsComputer, busy, myPlayer, rivalName, showOptions } = match
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  const partnerOnline = usePartnerOnline()

  const backButton = (
    <button type="button" onClick={onBack} className="text-link font-semibold">← Back</button>
  )

  if (match.loading) {
    return (
      <div className="space-y-4">
        {backButton}
        <p className="text-center text-muted">Loading…</p>
      </div>
    )
  }

  const outcome = view ? gameOutcome(view.status !== 'playing', view.winner, myPlayer) : null
  const [myWins, theirWins] = !view ? [0, 0] : myPlayer === 0 ? [view.wins_one, view.wins_two] : [view.wins_two, view.wins_one]

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {backButton}
        {(vsComputer || match.hasRow) && (
          <GameChip label="•••" ariaLabel="Options" expanded={showOptions} onClick={() => { match.setShowOptions((v) => !v) }} />
        )}
        <GameChip label={vsComputer ? 'vs Computer' : 'With partner'} disabled={busy} onClick={match.switchMode} />
        <h1 className={`ml-auto ${longTitle ? 'text-lg sm:text-2xl' : 'text-2xl'} font-extrabold text-ink`}>{title}</h1>
      </div>

      {match.error && <p className="text-center text-sm text-danger">{match.error}</p>}

      {/* Outside the start/game branch, so it also opens on the start screen. */}
      {showOptions && vsComputer && (
        <div className={PANEL}>
          <div className="space-y-2">
            <p className="text-sm font-semibold text-ink">Difficulty</p>
            <div className="grid grid-cols-2 gap-1.5">
              {(['chill', 'savy'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  aria-pressed={match.difficulty === level}
                  onClick={() => { match.setDifficulty(level) }}
                  className={`px-2 py-1.5 rounded-xl border text-sm font-bold shadow-card ${match.difficulty === level ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                  {level === 'chill' ? 'Chill' : 'Savy'}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted">{difficultyNote}</p>
          </div>
          {view && pickers}
          {view?.status === 'playing' && <GiveUp match={match} />}
        </div>
      )}

      {!view ? (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card p-4 space-y-3 text-center">
          <p className="text-sm text-muted">{vsComputer ? about.computer : about.partner}</p>
          {pickers}
          <button
            type="button"
            onClick={() => { void match.start() }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card">
            {vsComputer ? 'Play vs computer' : 'Start game'}
          </button>
          <p className="text-xs text-muted">{note}</p>
        </div>
      ) : (
        <>
          <PlayerCards match={match} online={!vsComputer && partnerOnline === true} />

          {children}

          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => { void match.newGame() }}
              className="px-5 py-2 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
              {view.status === 'playing' ? 'New game' : 'Play again'}
            </button>
            {match.undo && (
              <button
                type="button"
                onClick={match.undo}
                aria-label="Undo your last move"
                className="px-3 py-1.5 rounded-xl border border-line bg-card text-ink text-sm font-bold shadow-card">
                Undo
              </button>
            )}
          </div>

          {match.saveError && <p className="text-center text-sm text-danger">{match.saveError}</p>}

          {showOptions && !vsComputer && (
            <div className={PANEL}>
              {pickers}
              <div className="space-y-3">
                <p className="text-sm font-semibold text-ink">Turn alerts</p>
                <AlertsSection
                  soundOn={soundOn}
                  pushEnabled={pushEnabled}
                  pushBusy={pushBusy}
                  pushNote={pushNote}
                  onToggleSound={toggleSound}
                  onTogglePush={() => { void togglePush() }}
                />
              </div>
              {view.status === 'playing' && <GiveUp match={match} />}
            </div>
          )}

          {outcome && (
            <GameResult
              outcome={outcome}
              partnerName={rivalName}
              detail={tallyLine(me.display_name, myWins, theirWins, rivalName)}
              onPlayAgain={() => { void match.newGame() }}
              busy={busy}
            />
          )}
        </>
      )}
      {!vsComputer && partnerOnline === false && <PartnerOfflinePill name={rivalName} />}
    </div>
  )
}
