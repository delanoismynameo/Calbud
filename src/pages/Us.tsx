import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from '../auth/AuthProvider'
import { useProfile } from '../household/useProfile'
import { supabase } from '../lib/supabase'
import CopyCode from '../household/CopyCode'
import SwitchHousehold from '../household/SwitchHousehold'
import GoalsCard from '../household/GoalsCard'
import YouCard from '../household/YouCard'
import DataCard from '../household/DataCard'
import WeekCard from '../dashboard/WeekCard'
import WeekPlan from './WeekPlan'
import PersonDay from '../household/PersonDay'
import ConnectFour from '../game/ConnectFour'
import Mancala from '../game/Mancala'
import Pig from '../game/Pig'
import MealMatch from '../game/MealMatch'
import Reversi from '../game/Reversi'
import Dots from '../game/Dots'
import TicTacToe from '../game/TicTacToe'
import Gomoku from '../game/Gomoku'
import Dominoes from '../game/Dominoes'
import Bank from '../game/Bank'
import Draw from '../game/Draw'
import MiniGames from '../game/MiniGames'
import { PresenceProvider } from '../game/presence'
import { useConnect4Game } from '../game/useConnect4Game'
import { useMancalaGame } from '../game/useMancalaGame'
import { usePigGame } from '../game/usePigGame'
import { useMealMatchGame } from '../game/useMealMatchGame'
import { useReversiGame } from '../game/useReversiGame'
import { useDotsGame } from '../game/useDotsGame'
import { useTicTacToeGame } from '../game/useTicTacToeGame'
import { useGomokuGame } from '../game/useGomokuGame'
import { useDominoesGame } from '../game/useDominoesGame'
import { useBankGame } from '../game/useBankGame'
import { useDrawGame } from '../game/useDrawGame'
import { combinedWins } from '../game/gameWins'
import { useCanInstall } from '../pwa/installPromptInstance'
import { installHint, installText } from '../pwa/install'
import { installPrompt } from '../pwa/installPromptInstance'
import ThemeToggle from '../ui/ThemeToggle'

export default function Us() {
  const [viewing, setViewing] = useState<'me' | 'partner' | 'minigames' | 'connect4' | 'mancala' | 'pig' | 'meal-match' | 'reversi' | 'dots' | 'tic-tac-toe' | 'gomoku' | 'dominoes' | 'bank' | 'draw' | null>(null)
  const location = useLocation()
  const navigate = useNavigate()
  // The push deep link (#/us?game=connect4|mancala|pig|meal-match|reversi|dots|tic-tac-toe|gomoku|dominoes|bank|draw|hub) opens that screen
  // right away. The param is dropped at once, so the same link works again
  // and the address stays clean.
  useEffect(() => {
    const wanted = new URLSearchParams(location.search).get('game')
    if (wanted !== 'connect4' && wanted !== 'mancala' && wanted !== 'pig' && wanted !== 'meal-match' && wanted !== 'reversi' && wanted !== 'dots' && wanted !== 'tic-tac-toe' && wanted !== 'gomoku' && wanted !== 'dominoes' && wanted !== 'bank' && wanted !== 'draw' && wanted !== 'hub') return
    setViewing(wanted === 'hub' ? 'minigames' : wanted)
    navigate('/us', { replace: true })
  }, [location.search, navigate])
  const { session } = useAuth()
  const { profile, household, partner } = useProfile()
  const { game: c4Game } = useConnect4Game(household?.id)
  const { game: mancalaGame } = useMancalaGame(household?.id)
  const { game: pigGame } = usePigGame(household?.id)
  const { game: mealMatchGame } = useMealMatchGame(household?.id)
  const { game: reversiGame } = useReversiGame(household?.id)
  const { game: dotsGame } = useDotsGame(household?.id)
  const { game: ticTacToeGame } = useTicTacToeGame(household?.id)
  const { game: gomokuGame } = useGomokuGame(household?.id)
  const { game: dominoesGame } = useDominoesGame(household?.id)
  const { game: bankGame } = useBankGame(household?.id)
  const { game: drawGame } = useDrawGame(household?.id)
  const totalWins = combinedWins([c4Game, mancalaGame, pigGame, mealMatchGame, reversiGame, dotsGame, ticTacToeGame, gomokuGame, dominoesGame, bankGame, drawGame], profile?.id, partner?.id)

  const canInstall = useCanInstall()

  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
  const hint = installHint(navigator.userAgent, navigator.maxTouchPoints, standalone)

  const installBtn = canInstall ? (
    <button type="button" className="mt-3 px-4 py-2 rounded-2xl bg-coral-deep hover:bg-coral-deeper text-white font-bold" onClick={() => { void installPrompt.prompt() }}>Install app</button>
  ) : null

  if (viewing === 'me' && profile) {
    return <PersonDay person={profile} onBack={() => setViewing(null)} />
  }
  if (viewing === 'partner' && partner) {
    return <PersonDay person={partner} onBack={() => setViewing(null)} />
  }
  if (viewing === 'minigames' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <MiniGames
          householdId={household.id}
          me={profile}
          partner={partner}
          onBack={() => setViewing(null)}
          onOpen={(game) => setViewing(game)}
        />
      </PresenceProvider>
    )
  }
  if (viewing === 'connect4' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <ConnectFour householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }
  if (viewing === 'mancala' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <Mancala householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }
  if (viewing === 'pig' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <Pig householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }
  if (viewing === 'meal-match' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <MealMatch householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }
  if (viewing === 'reversi' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <Reversi householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }
  if (viewing === 'dots' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <Dots householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }
  if (viewing === 'tic-tac-toe' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <TicTacToe householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }
  if (viewing === 'gomoku' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <Gomoku householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }
  if (viewing === 'dominoes' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <Dominoes householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }

  if (viewing === 'bank' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <Bank householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }

  if (viewing === 'draw' && household && partner && profile) {
    return (
      <PresenceProvider householdId={household.id} me={profile} partner={partner}>
        <Draw householdId={household.id} me={profile} partner={partner} onBack={() => setViewing('minigames')} />
      </PresenceProvider>
    )
  }

  return (
    <div className="text-center space-y-5">
      <h1 className="text-2xl font-extrabold text-ink mb-4">Us</h1>
      {session && (
        <>
          <div className="bg-card rounded-3xl shadow-card p-5 text-center">
            <p className="text-ink mb-2">Signed in as <span className="text-muted">{session.user.email}</span></p>
            <button
              onClick={() => supabase.auth.signOut()}
              className="px-6 py-2 bg-coral-light text-link rounded-2xl font-semibold hover:bg-coral-light/70">Sign out</button>
          {installBtn}
          {!canInstall && hint !== null && (
            <p className="mt-3 text-xs text-muted max-w-sm mx-auto">{installText(hint)}</p>
          )}
        </div>

        <ThemeToggle />

        {household && (
            <div className="mt-6 space-y-4">
              <p className="text-lg font-extrabold text-ink">{household.name}</p>

              <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setViewing('me')} className="bg-card rounded-3xl shadow-card p-3 text-center w-full">
                  <div className="w-3 h-3 rounded-full mx-auto mb-1" style={{ backgroundColor: profile?.color ?? '#6366f1' }} />
                  <p className="text-sm font-semibold">{profile?.display_name}</p>
                </button>
                {partner ? (
                  <button type="button" onClick={() => setViewing('partner')} className="bg-card rounded-3xl shadow-card p-3 text-center w-full">
                    <div className="w-3 h-3 rounded-full mx-auto mb-1" style={{ backgroundColor: partner.color }} />
                    <p className="text-sm font-semibold">{partner.display_name}</p>
                  </button>
                ) : (
                  <div className="bg-card rounded-3xl shadow-card p-3 text-center">
                    <p className="text-muted text-xs">Waiting…</p>
                  </div>
                )}
              </div>
              {partner && <p className="text-xs text-muted">Tap a profile to see their day.</p>}
              <div className="max-w-sm mx-auto"><WeekCard /></div>
              <div className="max-w-sm mx-auto"><WeekPlan /></div>
              <div className="max-w-sm mx-auto"><YouCard /></div>
              <div className="max-w-sm mx-auto">
                <GoalsCard />
              </div>
              {partner && (
                <div className="max-w-sm mx-auto">
                  <button type="button" onClick={() => setViewing('minigames')} className="bg-card rounded-3xl shadow-card p-4 w-full flex items-center justify-between">
                    <span className="font-semibold text-ink">Mini games</span>
                    <span className="text-sm text-muted">
                      {profile && totalWins
                        ? `${profile.display_name} ${totalWins[0]} – ${totalWins[1]} ${partner.display_name}`
                        : `Play with ${partner.display_name} →`}
                    </span>
                  </button>
                </div>
              )}
              <div className="max-w-sm mx-auto"><DataCard /></div>

              {!partner && (
                <div className="max-w-sm mx-auto space-y-2">
                  <p className="text-sm text-muted">Waiting for your partner to join. Share this code:</p>
                  <CopyCode code={household.invite_code} />
                  <div className="pt-4">
                    <SwitchHousehold />
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  )
}
