import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import { BANK_CHOICES, bankPot, canBank, emptyBankState, isBankAction, isBankState, passBank, rollBank, SAFE_ROLLS, SAFE_SEVEN, type BankLastAction, type BankResult, type BankState, type BankStatus } from './bankRules'
import { other, rollDie, type Player } from './pigRules'
import { computerBanks } from './bankComputer'
import { saveBankGame, type BankGame } from './bankApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { BANK_SOURCE, useBankGame } from './useBankGame'
import { isWaiting, useCatchUp } from './sharedGame'
import { unlockAudio, playDropThud, playSeedTick, isC4SoundEnabled } from './c4Sound'
import { gameOutcome, tallyLine } from './gameOutcome'
import { isRecord, loadLocalGame, saveLocalGame } from './localGame'
import { useGameMode, type GameMode } from './gameMode'
import { useDifficulty } from './difficulty'
import { usePartnerOnline, PartnerOfflinePill } from './presence'
import { useGameSave } from './useGameSave'
import { useTurnAlerts, AlertsSection } from './turnAlerts'
import { useTurnCue } from './useTurnCue'
import { DieFace } from './DieFace'
import { GameChip } from './GameChip'
import { OptionButtons } from './OptionButtons'
import { optionsHint, useGameOptions } from './gameOptions'
import { ResignButton } from './ResignButton'
import { ScoreStrip } from './ScoreStrip'
import GameResult from './GameResult'

// Bank against the other person in your household (or against the computer),
// sharing one row in Supabase like the other mini games, with the same turn
// cues. There is no undo: taking back a 7 would be the whole game.

const MODE_KEY = 'calbud-bank-mode'
const OPTIONS_KEY = 'calbud-bank-options'
const localKey = (householdId: string) => `calbud-bank-local-${householdId}`

// How long the dice shake before they land, in ms (matches .pig-die-roll).
const ROLL_MS = 500

// This device's game against the computer, kept in localStorage.
interface LocalBank extends BankState {
  rounds: number
  status: BankStatus
  winner: Player | null
  startedBy: Player
  lastAction: BankLastAction | null
  // Wins on this device only; they never touch the household tallies.
  wins: [number, number]
}

// What the screen draws: the shared household game, or the local computer game.
type BankView = Omit<LocalBank, 'wins'> & { wins_one: number; wins_two: number }

const isLocalBank = (value: unknown): value is LocalBank =>
  isRecord(value) &&
  isBankState(value) &&
  BANK_CHOICES.rounds.some((rounds) => rounds === value.rounds) &&
  (value.status === 'playing' || value.status === 'finished') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  (value.lastAction === null || isBankAction(value.lastAction)) &&
  Array.isArray(value.wins) &&
  value.wins.length === 2 &&
  value.wins.every((n) => typeof n === 'number')

// Only the rules' own fields, so nothing else leaks into a saved state.
const toState = (v: BankState): BankState => ({
  scores: v.scores, pot: v.pot, rolls: v.rolls, round: v.round, banked: v.banked, turn: v.turn, rolled: v.rolled,
})

const wait = (ms: number) => new Promise<void>((resolve) => { window.setTimeout(resolve, ms) })
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const points = (n: number) => n.toLocaleString()

type Move = 'roll' | 'pass' | 'bank'

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function Bank({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useBankGame(householdId)
  const { busy, setBusy, saveError, persist } = useGameSave<BankGame>(['bank', householdId], saveBankGame)
  const [showOptions, setShowOptions] = useState(false)
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(BANK_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  const [difficulty, switchDifficulty] = useDifficulty()
  const partnerOnline = usePartnerOnline()
  // How many rounds this device starts new games with.
  const [options, setOptions] = useGameOptions(OPTIONS_KEY, BANK_CHOICES)
  const [local, setLocal] = useState<LocalBank | null>(() => loadLocalGame(localKey(householdId), isLocalBank))
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  // True while the dice shake; the faces land when the shake ends.
  const [rolling, setRolling] = useState(false)
  // One action at a time: a fast double tap must not spend two rolls.
  const actingRef = useRef(false)

  const myPlayer: Player = mode === 'computer' ? 0 : game ? (game.player_one === me.id ? 0 : 1) : 0
  const rivalName = mode === 'computer' ? 'Computer' : partner.display_name

  // A malformed row counts as "no game", so the start screen offers a fresh
  // one instead of crashing.
  const sharedView: BankView | null = game !== null && isBankState(game)
    ? {
        ...toState(game),
        rounds: game.rounds,
        status: game.status,
        winner: game.winner,
        startedBy: game.started_by,
        lastAction: isBankAction(game.last_action) ? game.last_action : null,
        wins_one: game.wins_one,
        wins_two: game.wins_two,
      }
    : null
  const view: BankView | null = mode === 'computer'
    ? local && { ...local, wins_one: local.wins[0], wins_two: local.wins[1] }
    : sharedView
  const myTurn = !!view && view.status === 'playing' && view.turn === myPlayer && !busy && !rolling

  const statusText = !view
    ? null
    : view.status === 'finished'
      ? view.winner === null
        ? "It's a draw!"
        : view.winner === myPlayer
          ? 'You win!'
          : `${rivalName} wins!`
      : view.turn === myPlayer
        ? 'Your turn'
        : mode === 'computer'
          ? 'Computer is playing…'
          : `${rivalName}'s turn`

  // What just happened, from the row's last action.
  const actionLine = (() => {
    const action = view?.lastAction ?? null
    if (!action) return 'Highest score after the last round wins'
    const who = action.player === myPlayer ? 'You' : rivalName
    if (action.kind === 'bank') return `${who} banked ${points(action.points)} pts`
    if (action.kind === 'pass' || !action.dice) return `${who} passed the dice`
    const rolled = `${who} rolled ${action.dice[0]} + ${action.dice[1]}`
    if (action.busted) return `${rolled} — a 7, the round is over`
    if (action.dice[0] === action.dice[1] && action.points !== SAFE_SEVEN) return `${rolled} — the bank doubled`
    return `${rolled} for ${points(action.points)} pts`
  })()

  // What the next roll can do.
  const riskLine = !view || view.status !== 'playing'
    ? 'The game is over'
    : view.rolls < SAFE_ROLLS
      ? `Safe roll ${view.rolls + 1} of ${SAFE_ROLLS} · a 7 or a double adds ${SAFE_SEVEN}`
      : 'A 7 ends the round · a double doubles the bank'

  const outcome = view ? gameOutcome(view.status !== 'playing', view.winner, myPlayer) : null
  const mySeriesWins = view ? (myPlayer === 0 ? view.wins_one : view.wins_two) : 0
  const theirSeriesWins = view ? view.wins_one + view.wins_two - mySeriesWins : 0

  const [pulsing, clearPulse] = useTurnCue(view?.turn ?? null, myPlayer, view?.status === 'playing')

  const storeLocal = (next: LocalBank) => {
    setLocal(next)
    saveLocalGame(localKey(householdId), next)
  }

  // One move by the rules, for either side. The dice are thrown here.
  const play = (v: BankView, move: Move, dice: [number, number]): BankResult | null => {
    const state = toState(v)
    const table = v.lastAction?.dice ?? null
    if (move === 'roll') return rollBank(state, dice, v.rounds, v.startedBy)
    if (move === 'pass') return passBank(state, table)
    return bankPot(state, table, v.rounds, v.startedBy)
  }

  // Shake the dice (for a roll), then land the move on the shared row or on
  // this device's game.
  const act = async (v: BankView, move: Move) => {
    if (actingRef.current) return
    actingRef.current = true
    try {
      const result = play(v, move, [rollDie(), rollDie()])
      if (!result) return
      if (move === 'roll') {
        setRolling(true)
        if (!reducedMotion()) await wait(ROLL_MS)
      }
      if (isC4SoundEnabled()) {
        if (move === 'roll') playDropThud()
        else playSeedTick()
      }
      const won = (player: Player) => (result.finished && result.winner === player ? 1 : 0)
      const status: BankStatus = result.finished ? 'finished' : 'playing'
      if (mode === 'computer') {
        if (!local) return
        storeLocal({ ...local, ...result.state, status, winner: result.winner, lastAction: result.action, wins: [local.wins[0] + won(0), local.wins[1] + won(1)] })
        return
      }
      if (!game) return
      const saved = await persist(
        {
          ...game,
          ...result.state,
          status,
          winner: result.winner,
          wins_one: game.wins_one + won(0),
          wins_two: game.wins_two + won(1),
          last_action: result.action,
          updated_at: new Date().toISOString(),
        },
        'Could not make that move. Try again.',
        game,
      )
      if (saved && !result.finished && result.state.turn !== myPlayer) {
        void notifyTurnPush(householdId, session?.access_token, 'bank')
      }
    } finally {
      setRolling(false)
      actingRef.current = false
    }
  }

  const tap = (move: Move) => {
    if (!view || !myTurn) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    void act(view, move)
  }

  // The computer's turn: think for a moment, then take ONE step, so you can
  // follow it. The effect runs again after every state change.
  useEffect(() => {
    if (mode !== 'computer' || !view || view.status !== 'playing' || view.turn !== 1) return
    const id = window.setTimeout(() => {
      const move: Move = computerBanks(view, difficulty, view.rounds) ? 'bank' : view.rolled ? 'pass' : 'roll'
      setBusy(true)
      void act(view, move).finally(() => { setBusy(false) })
    }, 1000)
    return () => { window.clearTimeout(id) }
  }, [mode, local, difficulty])

  // A game that just ended nudges the partner's phone once per finish; the
  // edge function derives the actual result from the row.
  const prevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode !== 'partner' || !prev || !status) return
    if (prev === 'playing' && status !== 'playing') {
      void notifyGameOverPush(householdId, session?.access_token, 'bank')
    }
  }, [mode, game?.status])

  // The partner's roll lands on this phone through the shared row: shake the
  // dice once for it. Never for my own roll, on first load, or under reduced
  // motion. The roll count is part of the signature, so equal rolls both shake.
  const lastActionRef = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    if (mode !== 'partner' || !game) return
    const action = game.last_action
    const sig = action === null ? null : JSON.stringify([action, game.round, game.rolls])
    const prev = lastActionRef.current
    lastActionRef.current = sig
    if (prev === undefined || action === null || sig === prev) return
    if (action.player === myPlayer || action.kind !== 'roll' || reducedMotion()) return
    setRolling(true)
    if (isC4SoundEnabled()) playDropThud()
    const id = window.setTimeout(() => { setRolling(false) }, ROLL_MS)
    return () => { window.clearTimeout(id) }
  }, [game, mode, myPlayer])

  const changeMode = (next: GameMode) => {
    switchMode(next)
    setShowOptions(false)
  }

  // Giving up hands the win to the other side.
  const resign = async () => {
    setShowOptions(false)
    if (mode === 'computer') {
      if (!local || local.status !== 'playing') return
      storeLocal({ ...local, status: 'finished', winner: 1, wins: [local.wins[0], local.wins[1] + 1] })
      return
    }
    if (!game || busy || game.status !== 'playing') return
    const winner = other(myPlayer)
    await persist(
      {
        ...game,
        status: 'finished',
        winner,
        wins_one: game.wins_one + (winner === 0 ? 1 : 0),
        wins_two: game.wins_two + (winner === 1 ? 1 : 0),
        updated_at: new Date().toISOString(),
      },
      'Could not record the resignation. Try again.',
      game,
    )
  }

  const startLocalGame = (startedBy: Player, wins: [number, number]) => {
    storeLocal({ ...emptyBankState(startedBy), rounds: options.rounds, status: 'playing', winner: null, startedBy, lastAction: null, wins })
  }

  // "Play again" / "New game": alternates who starts, like the other games.
  const newGame = async () => {
    if (busy || actingRef.current) return
    if (mode === 'computer') {
      if (local) startLocalGame(other(local.startedBy), local.wins)
      return
    }
    if (!game) return
    const starter = other(game.started_by)
    const saved = await persist(
      { ...game, ...emptyBankState(starter), started_by: starter, status: 'playing', winner: null, last_action: null, updated_at: new Date().toISOString() },
      'Could not start a new game. Try again.',
      game,
    )
    if (saved) void notifyTurnPush(householdId, session?.access_token, 'bank')
  }

  const startGame = async () => {
    await persist(
      {
        household_id: householdId,
        player_one: me.id,
        ...emptyBankState(),
        rounds: options.rounds,
        started_by: 0,
        status: 'playing',
        winner: null,
        wins_one: 0,
        wins_two: 0,
        last_action: null,
        updated_at: new Date().toISOString(),
      },
      'Could not start the game. Try again.',
      game,
    )
  }

  // Before the first roll a pick applies at once; after it, it waits
  // (computer) or is locked (shared game).
  const untouched = !!view && view.status === 'playing' && view.lastAction === null
  const roundsPicker = (
    <OptionButtons
      label="Rounds"
      value={mode === 'partner' && view ? view.rounds : options.rounds}
      options={[...BANK_CHOICES.rounds].sort((a, b) => a - b).map((rounds) => ({ value: rounds as number, label: `${rounds} rounds` }))}
      onPick={(picked) => {
        const rounds = BANK_CHOICES.rounds.find((choice) => choice === picked)
        if (!rounds) return
        setOptions({ rounds })
        if (!untouched) return
        if (mode === 'computer') {
          if (local) storeLocal({ ...local, rounds })
        } else if (game) {
          void persist({ ...game, rounds, updated_at: new Date().toISOString() }, 'Could not change that. Try again.', game)
        }
      }}
      disabled={busy || rolling || (mode === 'partner' && !!view && !untouched)}
      hint={optionsHint(mode === 'computer', !!view, untouched)}
    />
  )

  const backButton = (
    <button type="button" onClick={onBack} className="text-link font-semibold">← Back</button>
  )

  if (loading) {
    return (
      <div className="space-y-4">
        {backButton}
        <p className="text-center text-muted">Loading…</p>
      </div>
    )
  }

  // The dice on the table: the last roll, or blank ones before the first.
  const dice = view?.lastAction?.dice ?? [null, null]

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {backButton}
        {(mode === 'computer' || game) && (
          <GameChip
            label="•••"
            ariaLabel="Options"
            expanded={showOptions}
            onClick={() => { setShowOptions((v) => !v) }}
          />
        )}
        <GameChip
          label={mode === 'computer' ? 'vs Computer' : 'With partner'}
          disabled={busy || rolling}
          onClick={() => { changeMode(mode === 'computer' ? 'partner' : 'computer') }}
        />
        <h1 className="ml-auto text-2xl font-extrabold text-ink">Bank</h1>
      </div>

      {error && <p className="text-center text-sm text-danger">{error}</p>}

      {showOptions && mode === 'computer' && (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4">
          <OptionButtons
            label="Difficulty"
            value={difficulty}
            options={[{ value: 'chill', label: 'Chill' }, { value: 'savy', label: 'Savy' }]}
            onPick={switchDifficulty}
            hint={difficulty === 'chill' ? 'Banks as soon as there are 100 points.' : 'Waits for a big bank, and plays the last round to win.'}
          />
          {view && roundsPicker}
          {local && local.status === 'playing' && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Give up</p>
              <ResignButton rivalName="Computer" disabled={busy} onResign={() => { void resign() }} />
            </div>
          )}
        </div>
      )}

      {!view ? (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card p-4 space-y-3 text-center">
          <p className="text-sm text-muted">
            {mode === 'computer'
              ? 'A game of Bank against the computer. Wins here stay on this device and never count toward the household tallies.'
              : `Play Bank with ${partner.display_name}. Every move syncs to their phone right away.`}
          </p>
          <ul className="list-disc space-y-1 pl-5 text-left text-xs text-muted">
            <li>You take turns rolling two dice, and every roll grows one shared bank.</li>
            <li>The first {SAFE_ROLLS} rolls of a round are safe: a 7 or a double adds {SAFE_SEVEN}.</li>
            <li>After that a double doubles the bank, and a 7 ends the round.</li>
            <li>Bank to take the points and sit out the round. If the 7 comes first, you get nothing.</li>
          </ul>
          {roundsPicker}
          <button
            type="button"
            disabled={busy}
            onClick={() => { if (mode === 'computer') { startLocalGame(0, [0, 0]) } else { void startGame() } }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
            {mode === 'computer' ? 'Play vs computer' : 'Start game'}
          </button>
          {saveError && <p className="text-center text-sm text-danger">{saveError}</p>}
        </div>
      ) : (
        <>
          <div className="max-w-sm mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {([myPlayer, other(myPlayer)] as Player[]).map((player, idx) => {
              const wins = player === 0 ? view.wins_one : view.wins_two
              const name = player === myPlayer ? me.display_name : rivalName
              const active = view.status === 'playing' && view.turn === player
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
                  <div className={`min-w-0 bg-card rounded-2xl shadow-card p-1.5 ${active ? 'ring-2 ring-c4-gold' : ''}`}>
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-ink truncate min-w-0">{name}</p>
                      {mode === 'partner' && player !== myPlayer && partnerOnline === true && (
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

          {/* The wooden panel: the shared bank, the dice, the scores and the moves. */}
          <div className="max-w-sm mx-auto mancala-board rounded-3xl p-4 space-y-3">
            <div className="bg-mancala-hole rounded-2xl px-3 py-2 text-center text-white">
              <p className="text-xs font-semibold text-white/80">Round {view.round} of {view.rounds} · in the bank</p>
              <p data-testid="pot" className="text-4xl font-extrabold tabular-nums leading-tight">{points(view.pot)}</p>
              <p className="text-xs text-white/80">{riskLine}</p>
            </div>
            <div className="flex items-center justify-center gap-3">
              {dice.map((value, index) => (
                <div key={index} className={rolling ? 'pig-die-rolling' : ''}>
                  <DieFace value={value} className="w-20 h-20 p-2" />
                </div>
              ))}
            </div>
            <ScoreStrip
              sides={[
                { name: me.display_name, score: view.scores[myPlayer], mark: view.banked[myPlayer] ? '✓' : undefined },
                { name: rivalName, score: view.scores[other(myPlayer)], mark: view.banked[other(myPlayer)] ? '✓' : undefined },
              ]}
              middle={view.banked[myPlayer] ? 'You banked' : view.banked[other(myPlayer)] ? `${rivalName} is out` : undefined}
              line={actionLine}
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!myTurn}
                onClick={() => { tap(view.rolled ? 'pass' : 'roll') }}
                className="px-4 py-3 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                {view.rolled && view.turn === myPlayer ? 'Pass the dice' : 'Roll'}
              </button>
              <button
                type="button"
                disabled={!myTurn || !canBank(view)}
                onClick={() => { tap('bank') }}
                className="px-4 py-3 bg-card text-ink border border-line rounded-2xl font-bold shadow-card disabled:opacity-60">
                {canBank(view) && view.status === 'playing' ? `Bank ${points(view.pot)}` : 'Bank'}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-center">
            <button
              type="button"
              disabled={busy || rolling}
              onClick={() => { void newGame() }}
              className="px-5 py-2 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
              {view.status === 'playing' ? 'New game' : 'Play again'}
            </button>
          </div>

          {saveError && <p className="text-center text-sm text-danger">{saveError}</p>}

          {showOptions && mode === 'partner' && game && (
            <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4">
              {roundsPicker}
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
              {view.status === 'playing' && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-ink">Give up</p>
                  <ResignButton rivalName={rivalName} disabled={busy} onResign={() => { void resign() }} />
                </div>
              )}
            </div>
          )}

          {outcome && (
            <GameResult
              outcome={outcome}
              partnerName={rivalName}
              detail={`${points(view.scores[myPlayer])} to ${points(view.scores[other(myPlayer)])} pts · ${tallyLine(me.display_name, mySeriesWins, theirSeriesWins, rivalName)}`}
              onPlayAgain={() => { void newGame() }}
              busy={busy}
            />
          )}
        </>
      )}
      {mode === 'partner' && partnerOnline === false && <PartnerOfflinePill name={rivalName} />}
    </div>
  )
}
