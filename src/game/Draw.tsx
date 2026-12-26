import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { queryClient } from '../lib/queryClient'
import type { Profile } from '../lib/types'
import {
  DRAW_CHOICES, emptyDrawState, ERASER, giveUpGuessing, GUESS_POINTS, guessWorth, INKS, isCloseGuess, isDrawState, isStroke, isWords, makeGuess, maskWord, MAX_POINTS,
  maxHints, openDrawing, other, PEN_WIDTHS, pointCount, QUICK_GUESS_MS, quickMsLeft, sendDrawing, takeHint, type DrawState, type Player, type Stroke,
} from './drawRules'
import { dealWords, MIN_OWN_WORDS, PACK_CHOICES, type PackChoice, type WordChoice } from './drawWords'
import { saveOwnWords, type DrawGame } from './drawApi'
import { notifyGameOverPush, notifyTurnPush } from './connect4Api'
import { DRAW_SOURCE, playDrawMove, useDrawGame } from './useDrawGame'
import { isWaiting, useCatchUp } from './sharedGame'
import { unlockAudio, playDropThud, playSeedTick, isC4SoundEnabled } from './c4Sound'
import { gameOutcome, tallyLine } from './gameOutcome'
import { isRecord, loadLocalGame, saveLocalGame } from './localGame'
import { usePartnerOnline, PartnerOfflinePill } from './presence'
import { useGameSave } from './useGameSave'
import { useTurnAlerts, AlertsSection } from './turnAlerts'
import { useTurnCue } from './useTurnCue'
import { DrawPad, DrawReplay } from './DrawCanvas'
import { GameChip } from './GameChip'
import { OptionButtons } from './OptionButtons'
import { optionsHint, useGameOptions } from './gameOptions'
import { OwnWords } from './OwnWords'
import { ResignButton } from './ResignButton'
import GameResult from './GameResult'

// Draw & Guess with the other person in your household, sharing one row in
// Supabase like the other mini games. Partner only: a computer can't guess a
// drawing. The drawing stays on the drawer's phone until it is sent.

const OPTIONS_KEY = 'calbud-draw-options'
const PACK_KEY = 'calbud-draw-pack'
const draftKey = (householdId: string) => `calbud-draw-draft-${householdId}`

const PACK_LABELS: Record<PackChoice, string> = {
  mixed: 'Mixed', things: 'Things', food: 'Food', animals: 'Animals', movies: 'Movies', doing: 'Doing', ours: 'Our words',
}
const LEVEL_LABELS = { 1: 'Easy', 2: 'Medium', 3: 'Hard' } as const
const WIDTH_NAMES = ['Thin', 'Medium', 'Thick'] as const

const QUICK_SECONDS = QUICK_GUESS_MS / 1000
const pts = (n: number) => `${n} ${n === 1 ? 'pt' : 'pts'}`

// The drawing in progress, kept on this phone so a reload or a look at
// another screen doesn't lose it.
interface Draft {
  // Which drawing of which game it is for.
  turnKey: string
  pack: PackChoice
  choices: WordChoice[]
  picked: WordChoice | null
  strokes: Stroke[]
}

const isWordChoice = (value: unknown): value is WordChoice =>
  isRecord(value) && typeof value.word === 'string' && (value.level === 1 || value.level === 2 || value.level === 3)

const isDraft = (value: unknown): value is Draft =>
  isRecord(value) &&
  typeof value.turnKey === 'string' &&
  PACK_CHOICES.some((pack) => pack === value.pack) &&
  Array.isArray(value.choices) && value.choices.every(isWordChoice) &&
  (value.picked === null || isWordChoice(value.picked)) &&
  Array.isArray(value.strokes) && value.strokes.every(isStroke)

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
}

export default function Draw({ householdId, me, partner, onBack }: Props) {
  const { session } = useAuth()
  const { game: row, loading, error } = useDrawGame(householdId)
  // A malformed row counts as "no game", so the start screen offers a fresh
  // one instead of crashing.
  const game = useMemo(() => (row !== null && isDrawState(row) ? row : null), [row])
  const queryKey = ['draw', householdId]
  const { busy, setBusy, saveError, persist } = useGameSave<DrawGame>(queryKey, playDrawMove)
  const [wordsError, setWordsError] = useState<string | null>(null)
  const [showOptions, setShowOptions] = useState(false)
  const [options, setOptions] = useGameOptions(OPTIONS_KEY, DRAW_CHOICES)
  const partnerOnline = usePartnerOnline()
  const { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush } = useTurnAlerts(me)

  const [draft, setDraft] = useState<Draft | null>(() => loadLocalGame(draftKey(householdId), isDraft))
  const [{ pack }, setPack] = useGameOptions(PACK_KEY, { pack: PACK_CHOICES })
  const [ink, setInk] = useState(0)
  const [width, setWidth] = useState(1)
  const [guess, setGuess] = useState('')
  const [givingUp, setGivingUp] = useState(false)
  // Counts the replays started here; 0 shows the drawing finished.
  const [run, setRun] = useState(0)
  // Ticks while the clock for a quick guess runs.
  const [nowMs, setNowMs] = useState(() => Date.now())

  const myPlayer: Player = game && game.player_one !== me.id ? 1 : 0
  const playing = game?.status === 'playing'
  const myTurn = !!game && playing && game.turn === myPlayer
  const drawing = myTurn && game.phase === 'draw'
  const guessing = myTurn && game.phase === 'guess'
  useCatchUp(DRAW_SOURCE, householdId, isWaiting(game, me.id))
  const opened = !!game && game.guess_started_at !== null
  const ownWords = isWords(row?.custom_words) ? row.custom_words : []

  const turnKey = game ? `${game.game_no}-${game.drawn}` : ''
  const activeDraft = drawing && draft?.turnKey === turnKey ? draft : null

  const [pulsing, clearPulse] = useTurnCue(game?.turn ?? null, myPlayer, playing)

  const quickLeft = game && guessing && opened ? quickMsLeft(game, nowMs) : 0
  const ticking = quickLeft > 0
  const worth = game ? guessWorth(game, nowMs) : 0
  useEffect(() => {
    if (!ticking) return
    const id = window.setInterval(() => { setNowMs(Date.now()) }, 1000)
    return () => { window.clearInterval(id) }
  }, [ticking])

  const storeDraft = (next: Draft | null) => {
    setDraft(next)
    saveLocalGame(draftKey(householdId), next)
  }

  // Lands a new state on the shared row, counting a win when it ends the game.
  const land = async (state: DrawState | null, failMessage = 'Could not save that. Try again.'): Promise<boolean> => {
    if (!game || !state || busy) return false
    const won = (player: Player) => (state.status === 'finished' && state.winner === player ? 1 : 0)
    const saved = await persist(
      { ...game, ...state, wins_one: game.wins_one + won(0), wins_two: game.wins_two + won(1), updated_at: new Date().toISOString() },
      failMessage,
    )
    // Sent once, by the phone that ended the game, and only after the save:
    // the edge function reads the result from the row.
    if (saved && state.status === 'finished') void notifyGameOverPush(householdId, session?.access_token, 'draw')
    return saved
  }

  // ---- Drawing ----

  const canUsePack = (choice: PackChoice) => choice !== 'ours' || ownWords.length >= MIN_OWN_WORDS
  const deal = (choice: PackChoice) => {
    if (!game) return
    const last = activeDraft?.choices.map((each) => each.word) ?? []
    storeDraft({ turnKey, pack: choice, choices: dealWords(choice, ownWords, [...game.used, ...last]), picked: null, strokes: [] })
  }
  const openPack: PackChoice = canUsePack(pack) ? pack : 'mixed'
  // A new drawing turn deals its first three words by itself.
  const needsWords = drawing && activeDraft === null
  useEffect(() => {
    if (needsWords) deal(openPack)
  }, [needsWords, turnKey])

  const room = MAX_POINTS - pointCount(activeDraft?.strokes ?? [])

  const send = async () => {
    if (!game || !activeDraft?.picked || busy) return
    unlockAudio()
    const { word, level } = activeDraft.picked
    setRun(0)
    const saved = await land(sendDrawing(game, word, level, activeDraft.strokes), 'Could not send the drawing. It is still here, try again.')
    if (!saved) return
    storeDraft(null)
    if (isC4SoundEnabled()) playDropThud()
    void notifyTurnPush(householdId, session?.access_token, 'draw')
  }

  // ---- Guessing ----

  const watch = async () => {
    if (!game) return
    unlockAudio()
    setRun((n) => n + 1)
    if (opened) return
    const now = Date.now()
    setNowMs(now)
    await land(openDrawing(game, now))
  }

  const submitGuess = async () => {
    if (!game || busy) return
    const next = makeGuess(game, guess, Date.now())
    setGuess('')
    if (!next) return
    const right = next.phase === 'draw'
    if (right) {
      setRun(0)
      setGivingUp(false)
    }
    if (!(await land(next, 'Could not send that guess. Try again.'))) {
      setGuess(guess)
      return
    }
    if (right && isC4SoundEnabled()) playSeedTick()
  }

  const giveUp = async () => {
    if (!game) return
    setGivingUp(false)
    setRun(0)
    if (await land(giveUpGuessing(game, Date.now()))) setGuess('')
  }

  // ---- The game ----

  const freshRow = (starter: Player, rounds: number, before: DrawGame | null): DrawGame => ({
    household_id: householdId,
    player_one: before?.player_one ?? me.id,
    game_no: (before?.game_no ?? 0) + 1,
    ...emptyDrawState(rounds, starter, before?.used ?? []),
    started_by: starter,
    wins_one: before?.wins_one ?? 0,
    wins_two: before?.wins_two ?? 0,
    custom_words: before?.custom_words ?? ownWords,
    updated_at: new Date().toISOString(),
  })

  const startGame = () => persist(freshRow(0, options.rounds, null), 'Could not start the game. Try again.')

  const newGame = async () => {
    if (!game || busy) return
    const next = freshRow(other(game.started_by), options.rounds, game)
    const saved = await persist(next, 'Could not start a new game. Try again.')
    if (!saved) return
    setRun(0)
    setGuess('')
    if (next.turn !== myPlayer) void notifyTurnPush(householdId, session?.access_token, 'draw')
  }

  const resign = async () => {
    setShowOptions(false)
    if (!game || !playing) return
    await land({ ...game, status: 'finished', winner: other(myPlayer) }, 'Could not record the resignation. Try again.')
  }

  const changeOwnWords = async (words: string[]) => {
    if (!row) return
    setBusy(true)
    setWordsError(null)
    try {
      await saveOwnWords(householdId, words)
      queryClient.setQueryData<DrawGame | null>(queryKey, (now) => (now ? { ...now, custom_words: words } : now))
    } catch {
      setWordsError('Could not save your words. Try again.')
    } finally {
      setBusy(false)
    }
  }

  // ---- The screen ----

  const nameOf = (player: Player) => (player === myPlayer ? me.display_name : partner.display_name)

  const statusText = !game
    ? null
    : !playing
      ? game.winner === null
        ? "It's a draw!"
        : game.winner === myPlayer
          ? 'You win!'
          : `${partner.display_name} wins!`
      : drawing
        ? 'You draw'
        : guessing
          ? 'You guess'
          : `${partner.display_name} ${game.phase === 'draw' ? 'draws' : 'guesses'}`

  const outcome = game ? gameOutcome(!playing, game.winner, myPlayer) : null
  const mySeriesWins = game ? (myPlayer === 0 ? game.wins_one : game.wins_two) : 0
  const theirSeriesWins = game ? game.wins_one + game.wins_two - mySeriesWins : 0

  const untouched = !!game && playing && game.phase === 'draw' && game.drawn === 0
  const roundsPicker = (
    <OptionButtons<number>
      label="Drawings each"
      value={game && playing ? game.rounds : options.rounds}
      options={[...DRAW_CHOICES.rounds].sort((a, b) => a - b).map((rounds) => ({ value: rounds, label: `${rounds}` }))}
      onPick={(picked) => {
        const rounds = DRAW_CHOICES.rounds.find((choice) => choice === picked)
        if (!rounds) return
        setOptions({ rounds })
        if (game && untouched) void land({ ...game, rounds }, 'Could not change that. Try again.')
      }}
      disabled={busy || (playing && !untouched)}
      hint={optionsHint(false, playing, untouched)}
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

  const last = game?.last_result ?? null
  const lastLine = last && (last.guessed
    ? `${nameOf(other(last.drawer))} guessed “${last.word}”${last.quick ? ' quickly' : ''}: +${pts(last.guesserPoints)}. ${nameOf(last.drawer)} drew it: +${pts(last.drawerPoints)}.`
    : `Nobody guessed “${last.word}”. No points this time.`)

  const lastDrawing = game && last && game.strokes.length > 0 && (
    <div className="space-y-2">
      <p className="text-center text-sm font-semibold text-white">{lastLine}</p>
      <div className="mx-auto max-w-48">
        <DrawReplay strokes={game.strokes} run={run} label={`${nameOf(last.drawer)}'s drawing of ${last.word}`} />
      </div>
    </div>
  )

  const lastGuess = game?.guesses[game.guesses.length - 1]

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        {backButton}
        {game && (
          <GameChip label="•••" ariaLabel="Options" expanded={showOptions} onClick={() => { setShowOptions((v) => !v) }} />
        )}
        <h1 className="ml-auto text-2xl font-extrabold text-ink">Draw & Guess</h1>
      </div>

      {error && <p className="text-center text-sm text-danger">{error}</p>}

      {!game ? (
        <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card p-4 space-y-3 text-center">
          <p className="text-sm text-muted">
            Draw a word, and {partner.display_name} guesses it. You don't have to be online at the same time.
          </p>
          <ul className="list-disc space-y-1 pl-5 text-left text-xs text-muted">
            <li>Drawing: an easy word earns you 1 point, medium 2, hard 3, but only if it's guessed.</li>
            <li>Guessing: {GUESS_POINTS} points. 1 less after {QUICK_SECONDS} seconds, 1 less per hint, but always at least 1.</li>
            <li>Then the guesser draws. Most points at the end wins.</li>
          </ul>
          {roundsPicker}
          <button
            type="button"
            disabled={busy}
            onClick={() => { void startGame() }}
            className="w-full px-6 py-2.5 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
            Start game
          </button>
          {saveError && <p className="text-center text-sm text-danger">{saveError}</p>}
        </div>
      ) : (
        <>
          {/* The scores, with the status pill between them. The side with
              something to do gets the gold ring. */}
          <div className="max-w-sm mx-auto grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            {([myPlayer, other(myPlayer)] as Player[]).map((player, idx) => (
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
                <div className={`min-w-0 bg-card rounded-2xl shadow-card p-1.5 ${playing && game.turn === player ? 'ring-2 ring-c4-gold' : ''}`}>
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-bold text-ink truncate min-w-0">{nameOf(player)}</p>
                    {player !== myPlayer && partnerOnline === true && (
                      <span aria-label={`${nameOf(player)} is online`} className="shrink-0 w-2.5 h-2.5 rounded-full bg-ring ring-1 ring-ink" />
                    )}
                  </div>
                  <p className="text-lg font-extrabold text-ink leading-none tabular-nums">
                    {game.scores[player]} <span className="text-xs font-semibold text-muted">pts</span>
                  </p>
                </div>
              </div>
            ))}
          </div>

          <div className="max-w-sm mx-auto mancala-board rounded-3xl p-3 space-y-3">
            <p className="text-center text-xs font-bold text-white">
              <span className="inline-block rounded-full bg-mancala-hole px-2.5 py-1">
                Drawing {Math.min(game.drawn + 1, game.rounds * 2)} of {game.rounds * 2}
              </span>
            </p>

            {drawing && activeDraft && !activeDraft.picked && (
              <>
                {last && <div className="bg-mancala-hole rounded-2xl p-3">{lastDrawing}</div>}
                <div className="space-y-2 rounded-2xl bg-card p-3">
                  <p className="text-center text-sm font-bold text-ink">Pick a word to draw</p>
                  {activeDraft.choices.map((choice) => (
                    <button
                      key={choice.word}
                      type="button"
                      onClick={() => { unlockAudio(); storeDraft({ ...activeDraft, picked: choice }) }}
                      className="flex w-full items-center justify-between gap-2 rounded-2xl bg-game-accent px-4 py-3 text-left font-bold text-white shadow-card">
                      <span className="min-w-0 break-words">{choice.word}</span>
                      <span className="shrink-0 text-xs font-semibold">
                        {activeDraft.pack === 'ours' ? '' : `${LEVEL_LABELS[choice.level]} · `}{pts(choice.level)}
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => { deal(activeDraft.pack) }}
                    className="w-full py-1 text-sm font-semibold text-link">
                    Other words
                  </button>
                  <div role="group" aria-label="Word pack" className="flex flex-wrap justify-center gap-1.5">
                    {PACK_CHOICES.map((choice) => (
                      <button
                        key={choice}
                        type="button"
                        aria-pressed={activeDraft.pack === choice}
                        disabled={!canUsePack(choice)}
                        onClick={() => { setPack({ pack: choice }); deal(choice) }}
                        className={`rounded-full border px-3 py-1 text-xs font-bold disabled:opacity-60 ${activeDraft.pack === choice ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
                        {PACK_LABELS[choice]}
                      </button>
                    ))}
                  </div>
                  {!canUsePack('ours') && (
                    <p className="text-center text-xs text-muted">Add your own words under ••• to play with them.</p>
                  )}
                </div>
              </>
            )}

            {drawing && activeDraft?.picked && (
              <>
                <div className="flex items-center justify-between gap-2 rounded-2xl bg-mancala-hole py-1.5 pl-3 pr-1.5 text-white">
                  <p className="min-w-0 break-words text-sm font-semibold">
                    Draw <span className="text-lg font-extrabold">{activeDraft.picked.word}</span>
                  </p>
                  {activeDraft.strokes.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => { storeDraft({ ...activeDraft, picked: null }) }}
                      className="shrink-0 px-2 py-2 text-sm font-bold underline">
                      Change
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => { void send() }}
                      className="shrink-0 rounded-xl bg-game-accent px-4 py-2 text-sm font-bold text-white shadow-card disabled:opacity-60">
                      Send
                    </button>
                  )}
                </div>
                <DrawPad
                  strokes={activeDraft.strokes}
                  ink={ink}
                  width={width}
                  room={busy ? 0 : room}
                  onStroke={(stroke) => { storeDraft({ ...activeDraft, strokes: [...activeDraft.strokes, stroke] }) }}
                />
                <div className="space-y-2 rounded-2xl bg-card p-2">
                  <div role="group" aria-label="Color" className="grid grid-cols-8 gap-1">
                    {INKS.map((each, index) => (
                      <button
                        key={each.name}
                        type="button"
                        aria-label={each.name}
                        aria-pressed={ink === index}
                        onClick={() => { setInk(index) }}
                        className={`mx-auto h-9 w-9 rounded-full border border-line ${ink === index ? 'ring-3 ring-game-accent ring-offset-2 ring-offset-card' : ''}`}
                        style={{ backgroundColor: each.color }}
                      />
                    ))}
                  </div>
                  <div className="grid grid-cols-6 gap-1">
                    {PEN_WIDTHS.map((size, index) => (
                      <button
                        key={size}
                        type="button"
                        aria-label={`${WIDTH_NAMES[index]} pen`}
                        aria-pressed={width === index}
                        onClick={() => { setWidth(index) }}
                        className={`flex h-10 items-center justify-center rounded-xl border ${width === index ? 'border-game-accent bg-game-accent text-white' : 'border-line bg-card text-ink'}`}>
                        <span className="rounded-full bg-current" style={{ width: 4 + index * 6, height: 4 + index * 6 }} />
                      </button>
                    ))}
                    <button
                      type="button"
                      aria-pressed={ink === ERASER}
                      onClick={() => { setInk(ERASER) }}
                      className={`h-10 rounded-xl border text-xs font-bold ${ink === ERASER ? 'border-game-accent bg-game-accent text-white' : 'border-line bg-card text-ink'}`}>
                      Eraser
                    </button>
                    <button
                      type="button"
                      disabled={activeDraft.strokes.length === 0 || busy}
                      onClick={() => { storeDraft({ ...activeDraft, strokes: activeDraft.strokes.slice(0, -1) }) }}
                      className="h-10 rounded-xl border border-line bg-card text-xs font-bold text-ink disabled:opacity-60">
                      Undo
                    </button>
                    <button
                      type="button"
                      disabled={activeDraft.strokes.length === 0 || busy}
                      onClick={() => { storeDraft({ ...activeDraft, strokes: [] }) }}
                      className="h-10 rounded-xl border border-line bg-card text-xs font-bold text-ink disabled:opacity-60">
                      Clear
                    </button>
                  </div>
                  {room < 1 && <p className="text-center text-xs text-muted">The paper is full. Undo a line to draw more.</p>}
                </div>
              </>
            )}

            {guessing && !opened && (
              <div className="space-y-3 rounded-2xl bg-card p-4 text-center">
                <p aria-hidden="true" className="text-4xl leading-none">🎨</p>
                <p className="text-sm font-semibold text-ink">
                  {partner.display_name} drew something {game.level === 1 ? 'easy' : game.level === 2 ? 'medium' : 'hard'}.
                </p>
                <p className="text-xs text-muted">Guess it for {GUESS_POINTS} points. 1 less after {QUICK_SECONDS} seconds, 1 less per hint. The clock starts when you open it.</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => { void watch() }}
                  className="w-full px-4 py-3 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                  Watch the drawing
                </button>
              </div>
            )}

            {guessing && opened && game.word !== null && (
              <>
                <DrawReplay strokes={game.strokes} run={run} label={`${partner.display_name}'s drawing`} />
                <div className="space-y-2 rounded-2xl bg-mancala-hole px-3 py-2 text-center text-white">
                  <p
                    aria-label={`The word: ${maskWord(game.word, game.hints).map((char) => (char === null ? 'blank' : char === ' ' ? 'space' : char)).join(', ')}`}
                    className="flex flex-wrap justify-center gap-x-1 gap-y-1.5">
                    {maskWord(game.word, game.hints).map((char, index) => (
                      char === ' '
                        ? <span key={index} aria-hidden="true" className="w-3" />
                        : <span key={index} aria-hidden="true" className={`w-4 text-center text-lg font-extrabold uppercase leading-6 ${char === null || /[\p{L}\p{N}]/u.test(char) ? 'border-b-2 border-white' : ''}`}>{char ?? '\u00a0'}</span>
                    ))}
                  </p>
                  <p aria-live="polite" className="text-xs text-white/80">
                    {lastGuess !== undefined
                      ? isCloseGuess(game.word, lastGuess) ? `“${lastGuess}” is so close!` : `Not “${lastGuess}”`
                      : 'What is it?'}
                    <span className="tabular-nums" aria-hidden="true"> · {pts(worth)}{ticking && worth > 1 ? ` for ${Math.ceil(quickLeft / 1000)}s` : ''}</span>
                  </p>
                </div>
                <form
                  className="flex gap-2"
                  onSubmit={(event) => { event.preventDefault(); void submitGuess() }}>
                  <input
                    type="text"
                    value={guess}
                    onChange={(event) => { setGuess(event.target.value) }}
                    aria-label="Your guess"
                    placeholder="Your guess"
                    maxLength={60}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    enterKeyHint="send"
                    className="min-w-0 flex-1 rounded-2xl border border-line bg-card px-4 py-3 text-base text-ink placeholder:text-muted"
                  />
                  <button
                    type="submit"
                    disabled={busy || guess.trim() === ''}
                    className="shrink-0 px-5 py-3 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                    Guess
                  </button>
                </form>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => { void watch() }}
                    className="px-2 py-2 bg-card text-ink border border-line rounded-2xl text-sm font-bold shadow-card">
                    Replay
                  </button>
                  <button
                    type="button"
                    disabled={busy || game.hints >= maxHints(game.word)}
                    onClick={() => { void land(takeHint(game)) }}
                    className="px-2 py-2 bg-card text-ink border border-line rounded-2xl text-sm font-bold shadow-card disabled:opacity-60">
                    {worth > 1 ? 'Hint (−1)' : 'Hint'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => { if (givingUp) { void giveUp() } else { setGivingUp(true) } }}
                    className={`px-2 py-2 bg-card border rounded-2xl text-sm font-bold shadow-card disabled:opacity-60 ${givingUp ? 'border-danger text-danger' : 'border-line text-ink'}`}>
                    {givingUp ? 'Sure?' : 'Give up'}
                  </button>
                </div>
              </>
            )}

            {playing && !myTurn && game.phase === 'guess' && (
              <>
                <DrawReplay strokes={game.strokes} run={run} label="Your drawing" />
                <div className="space-y-1 rounded-2xl bg-mancala-hole px-3 py-2 text-center text-white">
                  <p className="text-sm font-semibold">
                    {opened ? `${partner.display_name} is guessing “${game.word}”` : `Sent! Waiting for ${partner.display_name} to open “${game.word}”`}
                  </p>
                  {game.guesses.length > 0 && (
                    <p className="break-words text-xs text-white/80">Guesses so far: {game.guesses.slice(-12).join(', ')}</p>
                  )}
                  {game.hints > 0 && <p className="text-xs text-white/80">Hints used: {game.hints}</p>}
                </div>
              </>
            )}

            {((playing && !myTurn && game.phase === 'draw') || !playing) && (
              <div className="space-y-2 rounded-2xl bg-mancala-hole p-3 text-center text-white">
                {lastDrawing}
                {playing && <p className="text-sm font-semibold">{partner.display_name} is drawing something for you…</p>}
                {!playing && !last && <p className="text-sm font-semibold">The game is over</p>}
              </div>
            )}
          </div>

          {!playing && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={busy}
                onClick={() => { void newGame() }}
                className="px-5 py-2 bg-game-accent text-white rounded-2xl font-bold shadow-card disabled:opacity-60">
                Play again
              </button>
            </div>
          )}

          {saveError && <p className="text-center text-sm text-danger">{saveError}</p>}

          {showOptions && (
            <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-4">
              <OwnWords words={ownWords} disabled={busy} onChange={(words) => { void changeOwnWords(words) }} />
              {wordsError && <p className="text-sm text-danger">{wordsError}</p>}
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
              {playing && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-ink">Give up the game</p>
                  <ResignButton rivalName={partner.display_name} disabled={busy} onResign={() => { void resign() }} />
                </div>
              )}
            </div>
          )}

          {outcome && (
            <GameResult
              outcome={outcome}
              partnerName={partner.display_name}
              detail={`${game.scores[myPlayer]} to ${game.scores[other(myPlayer)]} pts · ${tallyLine(me.display_name, mySeriesWins, theirSeriesWins, partner.display_name)}`}
              onPlayAgain={() => { void newGame() }}
              busy={busy}
            />
          )}
        </>
      )}
      {partnerOnline === false && <PartnerOfflinePill name={partner.display_name} />}
    </div>
  )
}
