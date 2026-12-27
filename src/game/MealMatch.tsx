import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { MEAL_MATCH_SOURCE, useMealMatchGame } from './useMealMatchGame'
import { isWaiting, useCatchUp } from './sharedGame'
import { saveMealMatchGame, type MealMatchGame } from './mealMatchApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { useGameSave } from './useGameSave'
import { useGameMode } from './gameMode'
import { useDifficulty } from './difficulty'
import { useTurnAlerts, AlertsSection } from './turnAlerts'
import { useTurnCue } from './useTurnCue'
import { usePartnerOnline } from './presence'
import { GameChip } from './GameChip'
import { ResignButton } from './ResignButton'
import GameResult from './GameResult'
import MealMatchBoard from './MealMatchBoard'
import { unlockAudio, playDropThud } from './c4Sound'
import { gameOutcome, tallyLine } from './gameOutcome'
import { loadLocalGame, saveLocalGame } from './localGame'
import {
  computerMealMatchCard,
  rememberMealMatchCards,
} from './mealMatchComputer'
import {
  createLocalMealMatch,
  isLocalMealMatch,
  mealMatchLocalKey,
  type LocalMealMatch,
} from './mealMatchLocal'
import {
  createMealMatch,
  flipMealMatchCard,
  isMealMatchState,
  MEAL_MATCH_REVEAL_MS,
  mealMatchScores,
  otherMealMatchPlayer,
  resolveMealMatchTurn,
  type MealMatchPlayer,
  type MealMatchState,
  type MealMatchStatus,
} from './mealMatchRules'

const MODE_KEY = 'calbud-meal-match-mode'

interface MealMatchView extends MealMatchState {
  wins_one: number
  wins_two: number
}

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function MealMatch({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useMealMatchGame(householdId)
  // A row from before the migration is treated as no playable game, not as a
  // malformed board that could crash the screen.
  const shared = game && isMealMatchState(game) ? game : null
  const { busy, saveError, persist, persistQuiet } = useGameSave(['meal-match', householdId], saveMealMatchGame)
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(MEAL_MATCH_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  const [difficulty, switchDifficulty] = useDifficulty()
  const [local, setLocal] = useState<LocalMealMatch | null>(() =>
    loadLocalGame(mealMatchLocalKey(householdId), isLocalMealMatch),
  )
  const [showOptions, setShowOptions] = useState(false)
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  const partnerOnline = usePartnerOnline()

  const myPlayer: MealMatchPlayer = mode === 'computer'
    ? 0
    : shared && shared.player_one !== me.id ? 1 : 0
  const view: MealMatchView | null = mode === 'computer'
    ? local ? { ...local, wins_one: local.wins[0], wins_two: local.wins[1] } : null
    : shared
  const rivalName = mode === 'computer' ? 'Computer' : partner.display_name
  const scores = mealMatchScores(view?.matched ?? [])
  const myScore = myPlayer === 0 ? scores[0] : scores[1]
  const theirScore = myPlayer === 0 ? scores[1] : scores[0]
  const mySeriesWins = view ? (myPlayer === 0 ? view.wins_one : view.wins_two) : 0
  const theirSeriesWins = view ? (view.wins_one + view.wins_two) - mySeriesWins : 0
  const outcome = view ? gameOutcome(view.status === 'finished', view.winner, myPlayer) : null
  const canPlay = !!view && view.status === 'playing' && view.turn === myPlayer && !busy
  const statusText = !view
    ? null
    : view.status === 'finished'
      ? view.winner === null ? "It's a draw!" : view.winner === myPlayer ? 'You win!' : `${rivalName} wins!`
      : view.turn === myPlayer
        ? 'Your turn'
        : mode === 'computer' ? 'Computer is thinking…' : `${rivalName}'s turn`
  const [pulsing, clearPulse] = useTurnCue(view?.turn ?? null, myPlayer, view?.status === 'playing')

  const updateLocal = (next: LocalMealMatch) => {
    setLocal(next)
    saveLocalGame(mealMatchLocalKey(householdId), next)
  }

  const applyLocalOutcome = (outcome: MealMatchState) => {
    setLocal((prev) => {
      if (!prev) return prev
      const decided = prev.status === 'playing' && outcome.status === 'finished'
      const wins: [number, number] = [
        prev.wins[0] + (decided && outcome.winner === 0 ? 1 : 0),
        prev.wins[1] + (decided && outcome.winner === 1 ? 1 : 0),
      ]
      const next: LocalMealMatch = {
        ...outcome,
        started_by: prev.started_by,
        wins,
        memory: rememberMealMatchCards(prev.memory, outcome.foods, outcome.last_move?.cards ?? []),
      }
      saveLocalGame(mealMatchLocalKey(householdId), next)
      return next
    })
  }

  const startLocalGame = () => { updateLocal(createLocalMealMatch()) }

  const startGame = async () => {
    const next: MealMatchGame = {
      ...createMealMatch(0),
      household_id: householdId,
      player_one: me.id,
      started_by: 0,
      wins_one: 0,
      wins_two: 0,
      updated_at: new Date().toISOString(),
    }
    await persist(next, 'Could not start the game. Try again.', game)
  }

  const flip = async (card: number) => {
    if (!view || !canPlay) return
    unlockAudio()
    if (soundOn) playDropThud()
    const outcome = flipMealMatchCard(view, card)
    if (!outcome) return
    if (mode === 'computer') {
      applyLocalOutcome(outcome)
      return
    }
    if (!shared) return
    const decided = shared.status === 'playing' && outcome.status === 'finished'
    const next: MealMatchGame = {
      ...shared,
      ...outcome,
      wins_one: shared.wins_one + (decided && outcome.winner === 0 ? 1 : 0),
      wins_two: shared.wins_two + (decided && outcome.winner === 1 ? 1 : 0),
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not make that move. Try again.', shared)
    // A match keeps the turn; only a mismatch hands the opponent a move.
    if (saved && next.status === 'playing' && next.turn !== shared.turn) {
      void notifyTurnPush(householdId, session?.access_token, 'meal-match')
    }
  }

  const latestRef = useRef({ shared, local, mode })
  latestRef.current = { shared, local, mode }

  // Hide a mismatch after a short reveal. Either phone may resolve it; the
  // latest-ref check makes a late timer harmless after a faster flip.
  useEffect(() => {
    const current = mode === 'computer' ? local : shared
    if (!current?.awaiting || current.status !== 'playing') return
    const id = window.setTimeout(() => {
      const latest = latestRef.current
      if (mode === 'computer') {
        if (!latest.local?.awaiting) return
        setLocal((prev) => {
          if (!prev?.awaiting) return prev
          const next: LocalMealMatch = { ...prev, ...resolveMealMatchTurn(prev) }
          saveLocalGame(mealMatchLocalKey(householdId), next)
          return next
        })
      } else {
        if (!latest.shared?.awaiting) return
        const resolved = resolveMealMatchTurn(latest.shared)
        // Both phones may resolve the same mismatch. `before` is the row this
        // resolution was made from, so the slower phone cannot wipe the
        // partner's next flip; a save the database refuses (the partner got
        // there first) stays quiet and loads the current row.
        void persistQuiet(
          { ...latest.shared, ...resolved, updated_at: new Date().toISOString() },
          'Could not hide the cards. Try again.',
          latest.shared,
        )
      }
    }, MEAL_MATCH_REVEAL_MS)
    return () => { window.clearTimeout(id) }
  }, [mode, shared, local])

  // The computer thinks for a moment, then uses the same pure flip rules as
  // the human. It waits for a mismatch reveal before taking the next turn.
  useEffect(() => {
    if (mode !== 'computer' || !local || local.status !== 'playing' || local.turn !== 1 || local.awaiting) return
    const id = window.setTimeout(() => {
      const current = latestRef.current.local
      if (!current || current.status !== 'playing' || current.turn !== 1 || current.awaiting) return
      const card = computerMealMatchCard(current, current.memory, difficulty)
      if (card === null) return
      const outcome = flipMealMatchCard(current, card)
      if (outcome) applyLocalOutcome(outcome)
    }, 650)
    return () => { window.clearTimeout(id) }
  }, [mode, local, difficulty])

  const prevStatusRef = useRef<MealMatchStatus | null>(null)
  useEffect(() => {
    const status = shared?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status === 'finished') {
      void notifyGameOverPush(householdId, session?.access_token, 'meal-match')
    }
  }, [mode, shared?.status])

  const newGame = async () => {
    if (busy) return
    if (mode === 'computer') {
      if (!local) return
      const starter = otherMealMatchPlayer(local.started_by)
      updateLocal({
        ...createMealMatch(starter),
        started_by: starter,
        wins: local.wins,
        memory: Array<number | null>(local.foods.length).fill(null),
      })
      return
    }
    if (!shared) return
    const starter = otherMealMatchPlayer(shared.started_by)
    const next: MealMatchGame = {
      ...shared,
      ...createMealMatch(starter),
      started_by: starter,
      wins_one: shared.wins_one,
      wins_two: shared.wins_two,
      updated_at: new Date().toISOString(),
    }
    const saved = await persist(next, 'Could not start a new game. Try again.', shared)
    if (saved && next.turn !== myPlayer) void notifyTurnPush(householdId, session?.access_token, 'meal-match')
  }

  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      const winner = otherMealMatchPlayer(myPlayer)
      updateLocal({
        ...local,
        status: 'finished',
        winner,
        wins: [local.wins[0] + (winner === 0 ? 1 : 0), local.wins[1] + (winner === 1 ? 1 : 0)],
      })
      return
    }
    if (!shared || busy || shared.status !== 'playing') return
    const winner = otherMealMatchPlayer(myPlayer)
    await persist(
      {
        ...shared,
        status: 'finished',
        winner,
        wins_one: shared.wins_one + (winner === 0 ? 1 : 0),
        wins_two: shared.wins_two + (winner === 1 ? 1 : 0),
        updated_at: new Date().toISOString(),
      },
      'Could not record the resignation. Try again.',
      shared,
    )
  }

  const changeMode = (next: 'partner' | 'computer') => {
    switchMode(next)
    setShowOptions(false)
  }

  if (loading && mode === 'partner') {
    return (
      <div className="space-y-4">
        <button type="button" onClick={onBack} className="text-link font-semibold">← Back</button>
        <p className="text-center text-muted">Loading…</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <button type="button" onClick={onBack} className="text-link font-semibold">← Back</button>
        {(mode === 'computer' || shared) && (
          <GameChip label="•••" ariaLabel="Options" expanded={showOptions} onClick={() => { setShowOptions(!showOptions) }} />
        )}
        <GameChip
          label={mode === 'partner' ? 'vs Computer' : 'With partner'}
          onClick={() => { changeMode(mode === 'partner' ? 'computer' : 'partner') }}
        />
        <h1 className="ml-auto text-lg sm:text-2xl font-extrabold text-ink">Meal Match</h1>
      </div>
      {(saveError || (mode === 'partner' && error)) && <p className="text-center text-danger">{saveError ?? error}</p>}

      {showOptions && (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4">
          {mode === 'computer' && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Computer difficulty</p>
              <div className="grid grid-cols-2 gap-1.5">
                {(['chill', 'savy'] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={difficulty === level}
                    onClick={() => { switchDifficulty(level) }}
                    className={`px-3 py-1.5 rounded-xl border text-sm font-bold shadow-card ${difficulty === level ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                    {level === 'chill' ? 'Chill' : 'Savy'}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted">Chill plays randomly. Savy remembers revealed foods and looks for known pairs.</p>
            </div>
          )}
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
          {((mode === 'computer' && local?.status === 'playing') || (mode === 'partner' && shared?.status === 'playing')) && (
            <div>
              <p className="text-sm font-semibold text-ink mb-2">Give up</p>
              <ResignButton rivalName={rivalName} disabled={busy} onResign={() => { void resign() }} />
            </div>
          )}
        </div>
      )}

      {!view ? (
        <div className="text-center space-y-3 pt-2">
          <p className="text-muted">
            {mode === 'computer'
              ? 'A food-memory game against the computer. Wins here stay on this device.'
              : `Play Meal Match with ${partner.display_name}. Every flip syncs to their phone.`}
          </p>
          <p className="text-sm text-ink">Flip two cards. Match a pair to keep your turn; a mismatch passes it.</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => { if (mode === 'computer') startLocalGame(); else void startGame() }}
            className="px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
            {mode === 'computer' ? 'Play vs computer' : 'Start game'}
          </button>
        </div>
      ) : (
        <>
          <div className="max-w-sm mx-auto grid grid-cols-2 gap-2">
            <div className={`bg-card rounded-2xl shadow-card p-3 ${view.status === 'playing' && view.turn === myPlayer ? 'ring-2 ring-c4-gold' : ''}`}>
              <p className="text-sm font-bold text-ink truncate">{me.display_name}</p>
              <p className="text-lg font-extrabold text-ink">{myScore} <span className="text-xs font-semibold text-muted">pairs</span></p>
              <p className="text-xs text-muted">{mySeriesWins} wins</p>
            </div>
            <div className={`bg-card rounded-2xl shadow-card p-3 ${view.status === 'playing' && view.turn !== myPlayer ? 'ring-2 ring-c4-gold' : ''}`}>
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-bold text-ink truncate">{rivalName}</p>
                {mode === 'partner' && partnerOnline === true && (
                  <span className="w-2 h-2 rounded-full bg-emerald-600 ring-1 ring-ink shrink-0" aria-label={`${rivalName} is online`} />
                )}
              </div>
              <p className="text-lg font-extrabold text-ink">{theirScore} <span className="text-xs font-semibold text-muted">pairs</span></p>
              <p className="text-xs text-muted">{theirSeriesWins} wins</p>
            </div>
          </div>

          <div className="text-center">
            <span
              className={`inline-flex items-center bg-game-accent text-white font-bold text-sm rounded-full px-4 py-2 ${pulsing ? 'c4-turn-pulse' : ''}`}
              onAnimationEnd={(event) => { if (event.target === event.currentTarget) clearPulse() }}>
              {statusText}
            </span>
            <span aria-live="polite" className="sr-only">{statusText ?? ''}</span>
          </div>

          <MealMatchBoard
            state={view}
            myPlayer={myPlayer}
            rivalName={rivalName}
            canPlay={canPlay}
            onFlip={(card) => { void flip(card) }}
          />

          <p className="text-center text-xs text-muted">
            {view.awaiting ? 'Mismatch — the cards hide in a moment.' : 'Match a pair to keep your turn.'}
          </p>
          <div className="text-center">
            <button
              type="button"
              disabled={busy}
              onClick={() => { void newGame() }}
              className="px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
              {view.status === 'playing' ? 'New game' : 'Play again'}
            </button>
          </div>
        </>
      )}

      {outcome && view && (
        <GameResult
          outcome={outcome}
          partnerName={rivalName}
          detail={tallyLine(me.display_name, mySeriesWins, theirSeriesWins, rivalName)}
          onPlayAgain={() => { void newGame() }}
          busy={busy}
        />
      )}
    </div>
  )
}
