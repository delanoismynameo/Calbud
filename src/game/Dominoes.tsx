import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import type { Profile } from '../lib/types'
import {
  dealDominoes,
  drawDomino,
  isDominoesLastMove,
  isDominoesState,
  joinChain,
  legalEnds,
  mustDraw,
  other,
  pipSum,
  playDomino,
  type DominoesEnd,
  type DominoesLastMove,
  type DominoesResult,
  type DominoesState,
  type DominoesStatus,
  type Player,
  DOMINOES_CHOICES,
  setOf,
} from './dominoesRules'
import { computerDominoesMove } from './dominoesComputer'
import { layoutChain, tableWidth } from './dominoesLayout'
import { saveDominoesGame, type DominoesGame } from './dominoesApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { pushUndo, undoSteps, undoTo } from './undo'
import { DOMINOES_SOURCE, useDominoesGame } from './useDominoesGame'
import { isWaiting, useCatchUp } from './sharedGame'
import { unlockAudio, playDropThud, isC4SoundEnabled } from './c4Sound'
import { gameOutcome, tallyLine } from './gameOutcome'
import { isRecord, loadLocalGame, saveLocalGame } from './localGame'
import { useGameMode, type GameMode } from './gameMode'
import { useDifficulty } from './difficulty'
import { usePartnerOnline, PartnerOfflinePill } from './presence'
import { useGameSave } from './useGameSave'
import { useTurnAlerts, AlertsSection } from './turnAlerts'
import { useTurnCue } from './useTurnCue'
import { DominoFace } from './DominoFace'
import { GameChip } from './GameChip'
import { OptionButtons } from './OptionButtons'
import { optionsHint, useGameOptions, type OptionsOf } from './gameOptions'
import { ScoreStrip } from './ScoreStrip'
import { ResignButton } from './ResignButton'
import GameResult from './GameResult'

// Dominoes against the other person in your household (or the computer),
// sharing one row in Supabase with the same turn cues as the other games.

const MODE_KEY = 'calbud-dominoes-mode'
const OPTIONS_KEY = 'calbud-dominoes-options'
// v2: saves from before the draw pile existed can't be continued.
const localKey = (householdId: string) => `calbud-dominoes-local-v2-${householdId}`
// How long the computer waits before each tile it draws or plays.
const COMPUTER_PAUSE_MS = 800

interface Snapshot {
  state: DominoesState
  lastMove: DominoesLastMove | null
  turn: Player
}

// What the screen draws, for both kinds of game.
interface DominoesView {
  state: DominoesState
  status: DominoesStatus
  winner: Player | null
  wins: [number, number]
  lastMove: DominoesLastMove | null
}

// This device's game against the computer, kept in localStorage. Its wins
// never touch the household tallies.
interface LocalDominoes extends DominoesView {
  startedBy: Player
  history: Snapshot[]
}

const isLocalDominoes = (value: unknown): value is LocalDominoes =>
  isRecord(value) &&
  isDominoesState(value.state) &&
  (value.status === 'playing' || value.status === 'finished') &&
  (value.winner === null || value.winner === 0 || value.winner === 1) &&
  (value.startedBy === 0 || value.startedBy === 1) &&
  (value.lastMove === null || isDominoesLastMove(value.lastMove)) &&
  Array.isArray(value.wins) && value.wins.length === 2 && value.wins.every((n) => typeof n === 'number') &&
  Array.isArray(value.history) && value.history.every((entry) => isRecord(entry) && isDominoesState(entry.state))

const addWin = ([one, two]: [number, number], winner: Player | null): [number, number] =>
  [one + (winner === 0 ? 1 : 0), two + (winner === 1 ? 1 : 0)]

const tiles = (count: number) => `${count} ${count === 1 ? 'tile' : 'tiles'}`

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function Dominoes({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game, loading, error } = useDominoesGame(householdId)
  const { busy, saveError, persist } = useGameSave(['dominoes', householdId], saveDominoesGame)
  const [showOptions, setShowOptions] = useState(false)
  const [mode, switchMode] = useGameMode(MODE_KEY)
  useCatchUp(DOMINOES_SOURCE, householdId, mode === 'partner' && isWaiting(game, me.id))
  const [difficulty, switchDifficulty] = useDifficulty()
  // The set and mode new games start with on this device.
  const [options, setOptions] = useGameOptions(OPTIONS_KEY, DOMINOES_CHOICES)
  const partnerOnline = usePartnerOnline()
  const [local, setLocal] = useState<LocalDominoes | null>(() => loadLocalGame(localKey(householdId), isLocalDominoes))
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)
  // The tile picked from the hand while it fits both ends, by its hand index.
  const [picked, setPicked] = useState<number | null>(null)
  // One action at a time: a fast double tap must not spend two moves.
  const actingRef = useRef(false)

  const vsComputer = mode === 'computer'
  const myPlayer: Player = vsComputer || !game || game.player_one === me.id ? 0 : 1
  const rival = other(myPlayer)
  const rivalName = vsComputer ? 'Computer' : partner.display_name

  // A malformed row counts as "no game", so the start screen offers a fresh
  // one instead of crashing.
  const sharedView: DominoesView | null = game && isDominoesState(game)
    ? {
        state: { hands: game.hands, pile: game.pile, chain: game.chain, opener: game.opener, turn: game.turn, rules: game.rules },
        status: game.status,
        winner: game.winner,
        wins: [game.wins_one, game.wins_two],
        lastMove: isDominoesLastMove(game.last_move) ? game.last_move : null,
      }
    : null
  const view: DominoesView | null = vsComputer ? local : sharedView
  const playing = view?.status === 'playing'
  const myTurn = !!view && playing && view.state.turn === myPlayer && !busy
  const myHand = view ? view.state.hands[myPlayer] : []
  const rivalHand = view ? view.state.hands[rival] : []
  const set = view ? setOf(view.state) : 6
  const needsDraw = myTurn && mustDraw(view.state)

  const statusText = !view
    ? ''
    : !playing
      ? view.winner === null ? "It's a draw" : view.winner === myPlayer ? 'You win!' : `${rivalName} wins!`
      : view.state.turn === myPlayer
        ? 'Your turn'
        : vsComputer ? 'Computer is thinking…' : `${rivalName}'s turn`

  // What just happened, and what a picked tile or a stuck hand asks for.
  const actionLine = (() => {
    if (!view) return ''
    const move = view.lastMove
    if (!playing && rivalHand.length > 0 && myHand.length > 0 && move !== null) {
      const [mine, theirs] = [pipSum(myHand), pipSum(rivalHand)]
      return `Nobody can play. Dots left: you ${mine}, ${rivalName} ${theirs}`
    }
    if (!playing && !move) return view.winner === myPlayer ? `${rivalName} gave up` : 'You gave up'
    if (picked !== null) return 'It fits both ends. Tap where you want it'
    if (!move) return view.state.turn === myPlayer ? 'Play any tile to start' : `${rivalName} starts`
    const iMoved = move.player === myPlayer
    const who = iMoved ? 'You' : rivalName
    const drew = move.drew > 0 ? `drew ${tiles(move.drew)}` : ''
    const played = move.tile ? `played ${move.tile[0]}-${move.tile[1]}` : ''
    const did = `${who} ${[drew, played].filter(Boolean).join(' and ')}`
    if (move.skipped) return iMoved ? `${did}. ${rivalName} can't play, so go again` : `${did}. You can't play, so they go again`
    return did
  })()

  const outcome = view ? gameOutcome(!playing, view.winner, myPlayer) : null
  const [pulsing, clearPulse] = useTurnCue(view?.state.turn ?? null, myPlayer, playing)

  // A picked tile only means something for the hand it was picked from.
  useEffect(() => { setPicked(null) }, [view?.state.turn, myHand.length, mode])

  const storeLocal = (next: LocalDominoes) => {
    setLocal(next)
    saveLocalGame(localKey(householdId), next)
  }

  // Lands one action (a tile played or drawn) on whichever game is open.
  const land = async (before: DominoesView, result: DominoesResult, played: Pick<DominoesLastMove, 'tile' | 'end'>) => {
    const mover = before.state.turn
    // Tiles drawn earlier in this same turn still count.
    const earlier = before.lastMove?.player === mover && before.lastMove.tile === null ? before.lastMove.drew : 0
    const lastMove: DominoesLastMove = { player: mover, ...played, drew: earlier + (played.tile ? 0 : 1), skipped: result.skipped }
    const status: DominoesStatus = result.finished ? 'finished' : 'playing'
    const wins = addWin(before.wins, result.winner)
    if (played.tile && isC4SoundEnabled()) playDropThud()
    if (vsComputer) {
      if (!local) return
      storeLocal({
        ...local,
        state: result.state,
        status,
        winner: result.winner,
        wins,
        lastMove,
        history: pushUndo(local.history, { state: before.state, lastMove: before.lastMove, turn: mover }),
      })
      return
    }
    if (!game) return
    const saved = await persist({
      ...game,
      ...result.state,
      status,
      winner: result.winner,
      wins_one: wins[0],
      wins_two: wins[1],
      last_move: lastMove,
      updated_at: new Date().toISOString(),
    }, 'Could not make that move. Try again.', game)
    if (saved && !result.finished && result.state.turn !== myPlayer) {
      void notifyTurnPush(householdId, session?.access_token, 'dominoes')
    }
  }

  const act = async (action: (current: DominoesView) => Promise<void>) => {
    if (!view || !myTurn || actingRef.current) return
    // A tap is the gesture that lets the browser allow sound later (iOS).
    unlockAudio()
    actingRef.current = true
    try { await action(view) } finally { actingRef.current = false }
  }

  const play = (index: number, end: DominoesEnd) => act(async (current) => {
    const result = playDomino(current.state, index, end)
    if (!result) return
    setPicked(null)
    await land(current, result, { tile: myHand[index], end })
  })

  const draw = () => act(async (current) => {
    const result = drawDomino(current.state)
    if (result) await land(current, result, { tile: null, end: null })
  })

  // A tile that fits one end goes straight there; one that fits both waits
  // for a tap on the table.
  const tapTile = (index: number) => {
    if (!view) return
    const ends = legalEnds(view.state.chain, myHand[index])
    if (ends.length === 1) void play(index, ends[0])
    else if (ends.length === 2) setPicked(picked === index ? null : index)
  }

  // The computer's turn: one tile drawn or played per pause, until the turn
  // changes hands or the game ends.
  useEffect(() => {
    if (!vsComputer || !local || local.status !== 'playing' || local.state.turn !== 1) return
    const id = window.setTimeout(() => {
      const move = computerDominoesMove(local.state.hands[1], local.state.chain, difficulty, Math.random, setOf(local.state))
      const result = move ? playDomino(local.state, move.tileIndex, move.end) : drawDomino(local.state)
      if (result) void land(local, result, move ? { tile: local.state.hands[1][move.tileIndex], end: move.end } : { tile: null, end: null })
    }, COMPUTER_PAUSE_MS)
    return () => { window.clearTimeout(id) }
  }, [vsComputer, local, difficulty])

  // Undo (computer games only): back to your last action.
  const undoCount = vsComputer && local && playing ? undoSteps(local.history, (entry) => entry.turn, 0) : 0
  const undo = () => {
    const target = local && undoTo(local.history, (entry) => entry.turn, 0)
    if (!local || !target || undoCount === 0) return
    storeLocal({
      ...local,
      state: target.state,
      lastMove: target.lastMove,
      history: local.history.slice(0, local.history.length - undoCount),
    })
  }

  // You haven't played yet, so the set and mode can still change. (The
  // computer may have opened; that doesn't lock anything.)
  const untouched = !!view && playing && (vsComputer ? !(local?.history ?? []).some((entry) => entry.turn === 0) : view.lastMove === null)
  // Partner games show the options they are being played with.
  const shownOptions: OptionsOf<typeof DOMINOES_CHOICES> = !vsComputer && view ? { set, rules: view.state.rules ?? 'draw' } : options
  const pickOptions = (next: OptionsOf<typeof DOMINOES_CHOICES>) => {
    setOptions(next)
    if (!untouched) return
    setPicked(null)
    if (vsComputer) {
      if (local) storeLocal({ ...local, state: dealDominoes(local.startedBy, Math.random, next), lastMove: null, history: [] })
    } else if (game) {
      void persist({ ...game, ...dealDominoes(game.started_by, Math.random, next), updated_at: new Date().toISOString() }, 'Could not change that. Try again.', game)
    }
  }
  const lockOptions = busy || (!vsComputer && !!view && !untouched)

  // The first game, or the next one with the other side starting.
  const newGame = async () => {
    if (busy || actingRef.current) return
    setPicked(null)
    if (vsComputer) {
      const startedBy = local ? other(local.startedBy) : 0
      storeLocal({ state: dealDominoes(startedBy, Math.random, options), status: 'playing', winner: null, wins: local?.wins ?? [0, 0], lastMove: null, startedBy, history: [] })
      return
    }
    const startedBy = game ? other(game.started_by) : 0
    const saved = await persist({
      household_id: householdId,
      player_one: game?.player_one ?? me.id,
      // The next shared game keeps the set and mode of the last one.
      ...dealDominoes(startedBy, Math.random, view ? shownOptions : options),
      started_by: startedBy,
      status: 'playing',
      winner: null,
      wins_one: game?.wins_one ?? 0,
      wins_two: game?.wins_two ?? 0,
      last_move: null,
      updated_at: new Date().toISOString(),
    }, 'Could not start a new game. Try again.', game)
    if (saved && game) void notifyTurnPush(householdId, session?.access_token, 'dominoes')
  }

  const resign = async () => {
    setShowOptions(false)
    if (!view || !playing || busy) return
    const wins = addWin(view.wins, rival)
    if (vsComputer) {
      if (local) storeLocal({ ...local, status: 'finished', winner: rival, wins, lastMove: null })
      return
    }
    if (!game) return
    await persist({
      ...game,
      status: 'finished',
      winner: rival,
      wins_one: wins[0],
      wins_two: wins[1],
      last_move: null,
      updated_at: new Date().toISOString(),
    }, 'Could not record the resignation. Try again.', game)
  }

  // A shared game that just ended nudges the partner's phone once; the edge
  // function works the message out from the row.
  const prevStatusRef = useRef<string | null>(null)
  useEffect(() => {
    const status = game?.status ?? null
    const prev = prevStatusRef.current
    prevStatusRef.current = status
    if (mode === 'partner' && prev === 'playing' && status === 'finished') {
      void notifyGameOverPush(householdId, session?.access_token, 'dominoes')
    }
  }, [mode, game?.status])

  const changeMode = (next: GameMode) => {
    switchMode(next)
    setShowOptions(false)
  }

  const optionPickers = (
    <>
      <OptionButtons
        label="Tiles"
        value={shownOptions.set}
        options={[{ value: 6, label: 'Double six' }, { value: 9, label: 'Double nine' }]}
        onPick={(pick) => { pickOptions({ ...shownOptions, set: pick }) }}
        disabled={lockOptions}
      />
      <OptionButtons
        label="Mode"
        value={shownOptions.rules}
        options={[{ value: 'draw', label: 'Draw' }, { value: 'block', label: 'Block' }]}
        onPick={(rules) => { pickOptions({ ...shownOptions, rules }) }}
        disabled={lockOptions}
        hint={[
          shownOptions.rules === 'block' ? 'No drawing: if nothing fits, your turn is skipped.' : 'If nothing fits, draw from the pile until something does.',
          optionsHint(vsComputer, !!view, untouched),
        ].filter(Boolean).join(' ')}
      />
    </>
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

  const renderTable = ({ state, lastMove }: DominoesView) => {
    const { chain, opener } = state
    const width = tableWidth(set)
    const placed = layoutChain(chain, opener, width)
    const pickedTile = picked !== null ? myHand[picked] : undefined
    // Where the picked tile would land on each end.
    const spots = !pickedTile || chain.length === 0 ? [] : legalEnds(chain, pickedTile).flatMap((end) => {
      const next = joinChain(chain, pickedTile, end)
      if (!next) return []
      const spot = layoutChain(next, end === 'left' ? opener + 1 : opener, width)[end === 'left' ? 0 : next.length - 1]
      return [{ end, spot }]
    })
    // The table grows up and down with the chain, never below five rows.
    const all = [...placed, ...spots.map(({ spot }) => spot)]
    const top = Math.min(-2.5, ...all.map((tile) => tile.y - 0.3))
    const height = Math.max(2.5, ...all.map((tile) => tile.y + tile.h + 0.3)) - top
    const place = (tile: { x: number; y: number; w: number; h: number }) => ({
      left: `${(tile.x / width) * 100}%`,
      top: `${((tile.y - top) / height) * 100}%`,
      width: `${(tile.w / width) * 100}%`,
      height: `${(tile.h / height) * 100}%`,
    })
    const lastIndex = lastMove?.tile ? (lastMove.end === 'left' ? 0 : chain.length - 1) : -1
    return (
      <div
        role="group"
        aria-label={chain.length === 0 ? 'Empty table' : `Table: ${tiles(chain.length)}, open ends ${chain[0][0]} and ${chain[chain.length - 1][1]}`}
        className="relative"
        style={{ aspectRatio: `${width} / ${height}` }}>
        {placed.map((tile, i) => (
          // Keyed from the opening tile, so a tile keeps its key when the
          // left end grows.
          <span key={i - opener} className={`absolute flex p-[1px] ${i === lastIndex ? 'z-10' : ''}`} style={place(tile)}>
            <DominoFace a={tile.a} b={tile.b} vertical={tile.h > tile.w} marked={i === lastIndex} className="flex-1 min-w-0" />
          </span>
        ))}
        {spots.map(({ end, spot }) => (
          <button
            key={end}
            type="button"
            onClick={() => { if (picked !== null) void play(picked, end) }}
            aria-label={`Play it on the ${end} end`}
            className="domino-spot absolute z-20 rounded-[4px]"
            style={place(spot)}
          />
        ))}
      </div>
    )
  }

  return (
    // A long table can reach the floating Result button: leave room under it.
    <div className={`space-y-3 ${outcome ? 'pb-16' : ''}`}>
      <div className="flex items-center gap-2">
        {backButton}
        {(vsComputer || game) && (
          <GameChip label="•••" ariaLabel="Options" expanded={showOptions} onClick={() => { setShowOptions((open) => !open) }} />
        )}
        <GameChip
          label={vsComputer ? 'vs Computer' : 'With partner'}
          disabled={busy}
          onClick={() => { changeMode(vsComputer ? 'partner' : 'computer') }}
        />
        <h1 className="ml-auto text-lg sm:text-2xl font-extrabold text-ink">Dominoes</h1>
      </div>

      {error && <p className="text-center text-sm text-danger">{error}</p>}

      {showOptions && (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4">
          {vsComputer ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Difficulty</p>
              <div className="grid grid-cols-2 gap-1.5">
                {(['chill', 'savy'] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    aria-pressed={difficulty === level}
                    onClick={() => { switchDifficulty(level) }}
                    className={`px-2 py-1.5 rounded-xl border text-sm font-bold shadow-card ${difficulty === level ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                    {level === 'chill' ? 'Chill' : 'Savy'}
                  </button>
                ))}
              </div>
              <p className="text-xs text-muted">
                {difficulty === 'chill'
                  ? 'Plays any tile that fits.'
                  : 'Gets rid of heavy tiles and leaves you numbers you may not have.'}
              </p>
            </div>
          ) : (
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
          )}
          {view && optionPickers}
          {playing && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-ink">Give up</p>
              <ResignButton rivalName={rivalName} disabled={busy} onResign={() => { void resign() }} />
            </div>
          )}
        </div>
      )}

      {!view ? (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card p-4 space-y-3 text-center">
          <p className="text-sm text-muted">
            Match a tile to either end of the line. First to play every tile wins.
            {vsComputer
              ? ' Wins here stay on this device and never count toward the household tallies.'
              : ` Every move syncs to ${partner.display_name}'s phone right away.`}
          </p>
          {optionPickers}
          <button
            type="button"
            disabled={busy}
            onClick={() => { void newGame() }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
            {vsComputer ? 'Play vs computer' : 'Start game'}
          </button>
          <p className="text-xs text-muted">If nobody can play, the fewest dots left in hand wins.</p>
        </div>
      ) : (
        <>
          <div className="max-w-sm mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {[myPlayer, rival].map((player, idx) => (
              <div key={player} className="contents">
                {idx === 1 && (
                  <>
                    <span
                      onAnimationEnd={clearPulse}
                      className={`justify-self-center whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-bold shadow-card bg-game-accent text-white ${pulsing ? 'c4-turn-pulse' : ''}`}>
                      {statusText}
                    </span>
                    <span aria-live="polite" className="sr-only">{statusText}. {actionLine}</span>
                  </>
                )}
                <div className={`min-w-0 bg-card rounded-2xl shadow-card p-1.5 ${playing && view.state.turn === player ? 'ring-2 ring-c4-gold' : ''}`}>
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-bold text-ink truncate min-w-0">{player === myPlayer ? me.display_name : rivalName}</p>
                    {!vsComputer && player !== myPlayer && partnerOnline === true && (
                      <span role="img" aria-label={`${rivalName} is online`} className="shrink-0 w-2.5 h-2.5 rounded-full bg-ring ring-1 ring-ink" />
                    )}
                  </div>
                  <p className="text-lg font-extrabold text-ink leading-none">
                    {view.wins[player]} <span className="text-xs font-semibold text-muted">wins</span>
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="isolate max-w-sm mx-auto mancala-board rounded-3xl p-2 space-y-2">
            {renderTable(view)}
            {/* Tiles left in each hand (fewer is better) and in the pile. */}
            <ScoreStrip
              sides={[
                { name: me.display_name, score: myHand.length },
                { name: rivalName, score: rivalHand.length },
              ]}
              middle={view.state.rules === 'block' ? 'No drawing' : `Pile ${view.state.pile.length}`}
              line={actionLine}
            />
            <div role="group" aria-label="Your tiles" className="flex flex-wrap justify-center gap-1.5 py-1">
              {myHand.map((tile, index) => {
                const fits = myTurn && legalEnds(view.state.chain, tile).length > 0
                return (
                  <button
                    key={`${tile[0]}-${tile[1]}`}
                    type="button"
                    disabled={!fits}
                    onClick={() => { tapTile(index) }}
                    aria-label={`${tile[0]}-${tile[1]}${fits ? ', play this tile' : ''}`}
                    className={`flex ${myHand.length > 10 ? 'w-8 h-16' : 'w-10 h-20'} ${fits ? '' : 'opacity-55'} ${picked === index ? '-translate-y-1' : ''}`}>
                    <DominoFace a={tile[0]} b={tile[1]} vertical marked={picked === index} className="flex-1 min-w-0" />
                  </button>
                )
              })}
            </div>
            {/* The hand that lost stays hidden until the game is over. */}
            {!playing && rivalHand.length > 0 && (
              <div className="bg-mancala-hole rounded-2xl px-3 py-2 space-y-1.5">
                <p className="text-center text-xs font-semibold text-white">{rivalName}'s last {rivalHand.length === 1 ? 'tile' : 'tiles'}</p>
                <div className="flex flex-wrap justify-center gap-1">
                  {rivalHand.map((tile) => (
                    <DominoFace key={`${tile[0]}-${tile[1]}`} a={tile[0]} b={tile[1]} vertical className="w-6 h-12" />
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-center gap-3">
            {needsDraw ? (
              <button
                type="button"
                onClick={() => { void draw() }}
                className="px-5 py-2 bg-game-accent text-white rounded-2xl font-bold shadow-card">
                Nothing fits. Draw a tile
              </button>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => { void newGame() }}
                className="px-5 py-2 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                {playing ? 'New game' : 'Play again'}
              </button>
            )}
            {undoCount > 0 && (
              <button
                type="button"
                onClick={undo}
                aria-label="Undo your last move"
                className="px-3 py-1.5 rounded-xl border border-line bg-card text-ink text-sm font-bold shadow-card">
                Undo
              </button>
            )}
          </div>

          {saveError && <p className="text-center text-sm text-danger">{saveError}</p>}

          {outcome && (
            <GameResult
              outcome={outcome}
              partnerName={rivalName}
              detail={tallyLine(me.display_name, view.wins[myPlayer], view.wins[rival], rivalName)}
              onPlayAgain={() => { void newGame() }}
              busy={busy}
            />
          )}
        </>
      )}
      {!vsComputer && partnerOnline === false && <PartnerOfflinePill name={rivalName} />}
    </div>
  )
}
