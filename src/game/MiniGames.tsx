import { useMancalaGame } from './useMancalaGame'
import { useMealMatchGame } from './useMealMatchGame'
import { useConnect4Game } from './useConnect4Game'
import { usePigGame } from './usePigGame'
import { useReversiGame } from './useReversiGame'
import { useDotsGame } from './useDotsGame'
import { useTicTacToeGame } from './useTicTacToeGame'
import { useGomokuGame } from './useGomokuGame'
import { useDominoesGame } from './useDominoesGame'
import { useBankGame } from './useBankGame'
import { useDrawGame } from './useDrawGame'
import { combinedWins } from './gameWins'
import { GameThumbnail } from './GameThumbnail'
import { usePartnerOnline } from './presence'
import type { Profile } from '../lib/types'

// The mini games hub: every game the household offers, with its win tally.
// The combined score at the top adds the tallies of all games together; the
// Us page card shows the same combined number.

export type MiniGameId = 'connect4' | 'mancala' | 'pig' | 'meal-match' | 'reversi' | 'dots' | 'tic-tac-toe' | 'gomoku' | 'dominoes' | 'bank' | 'draw'

interface Props {
  householdId: string
  me: Profile
  partner: Profile
  onBack: () => void
  onOpen: (game: MiniGameId) => void
}

export default function MiniGames({ householdId, me, partner, onBack, onOpen }: Props) {
  const { game: c4 } = useConnect4Game(householdId)
  const { game: mancala } = useMancalaGame(householdId)
  const { game: pig } = usePigGame(householdId)
  const { game: mealMatch } = useMealMatchGame(householdId)
  const { game: reversi } = useReversiGame(householdId)
  const { game: dots } = useDotsGame(householdId)
  const { game: ticTacToe } = useTicTacToeGame(householdId)
  const { game: gomoku } = useGomokuGame(householdId)
  const { game: dominoes } = useDominoesGame(householdId)
  const { game: bank } = useBankGame(householdId)
  const { game: draw } = useDrawGame(householdId)
  const partnerOnline = usePartnerOnline()

  const total = combinedWins([c4, mancala, pig, mealMatch, reversi, dots, ticTacToe, gomoku, dominoes, bank, draw], me.id, partner.id)

  const winsLine = (wins_one: number, wins_two: number, player_one: string) => {
    // Show the tally with each name beside their own number.
    const mine = player_one === me.id ? wins_one : wins_two
    const theirs = player_one === me.id ? wins_two : wins_one
    return `${me.display_name} ${mine} – ${theirs} ${partner.display_name}`
  }

  // A live game's badge: whose move it is right now. "Your turn" gets the
  // gold ring so it reads as "tap this one"; the rest stay plain.
  const stateBadge = (status: string, turn: number, player_one: string): { text: string; mine: boolean } | null => {
    if (status !== 'playing') return null
    const mySide = player_one === me.id ? 0 : 1
    if (turn === mySide) return { text: 'Your turn', mine: true }
    return { text: `${partner.display_name}'s turn`, mine: false }
  }

  const rows: { id: MiniGameId; name: string; blurb: string; wins: string | null; badge: { text: string; mine: boolean } | null }[] = [
    {
      id: 'draw',
      name: 'Draw & Guess',
      blurb: 'Draw a word with your finger, and your partner guesses it.',
      wins: draw ? winsLine(draw.wins_one, draw.wins_two, draw.player_one) : null,
      badge: draw ? stateBadge(draw.status, draw.turn, draw.player_one) : null,
    },
    {
      id: 'connect4',
      name: 'Connect Four',
      blurb: 'Line up four discs before your partner does.',
      wins: c4 ? winsLine(c4.wins_one, c4.wins_two, c4.player_one) : null,
      badge: c4 ? stateBadge(c4.status, c4.turn, c4.player_one) : null,
    },
    {
      id: 'mancala',
      name: 'Mancala',
      blurb: 'Sow the seeds, fill your store, out-score your partner.',
      wins: mancala ? winsLine(mancala.wins_one, mancala.wins_two, mancala.player_one) : null,
      badge: mancala ? stateBadge(mancala.status, mancala.turn, mancala.player_one) : null,
    },
    {
      id: 'pig',
      name: 'Pig',
      blurb: 'Bank points before a 1 steals them. Five ways to play.',
      wins: pig ? winsLine(pig.wins_one, pig.wins_two, pig.player_one) : null,
      badge: pig ? stateBadge(pig.status, pig.turn, pig.player_one) : null,
    },
    {
      id: 'bank',
      name: 'Bank',
      blurb: 'Grow one shared pot, and bank it before a 7 takes it all.',
      wins: bank ? winsLine(bank.wins_one, bank.wins_two, bank.player_one) : null,
      badge: bank ? stateBadge(bank.status, bank.turn, bank.player_one) : null,
    },
    {
      id: 'meal-match',
      name: 'Meal Match',
      blurb: 'Flip food cards, make pairs, and remember what you saw.',
      wins: mealMatch ? winsLine(mealMatch.wins_one, mealMatch.wins_two, mealMatch.player_one) : null,
      badge: mealMatch ? stateBadge(mealMatch.status, mealMatch.turn, mealMatch.player_one) : null,
    },
    {
      id: 'reversi',
      name: 'Reversi',
      blurb: 'Trap discs between two of yours to flip them — most discs wins.',
      wins: reversi ? winsLine(reversi.wins_one, reversi.wins_two, reversi.player_one) : null,
      badge: reversi ? stateBadge(reversi.status, reversi.turn, reversi.player_one) : null,
    },
    {
      id: 'dots',
      name: 'Dots & Boxes',
      blurb: 'Complete the fourth side of a square to take it — most squares wins.',
      wins: dots ? winsLine(dots.wins_one, dots.wins_two, dots.player_one) : null,
      badge: dots ? stateBadge(dots.status, dots.turn, dots.player_one) : null,
    },
    {
      id: 'tic-tac-toe',
      name: 'Tic Tac Toe',
      blurb: 'Three in a row wins, a full board is a draw.',
      wins: ticTacToe ? winsLine(ticTacToe.wins_one, ticTacToe.wins_two, ticTacToe.player_one) : null,
      badge: ticTacToe ? stateBadge(ticTacToe.status, ticTacToe.turn, ticTacToe.player_one) : null,
    },
    {
      id: 'gomoku',
      name: 'Gomoku',
      blurb: 'Place stones and line up five in a row to win.',
      wins: gomoku ? winsLine(gomoku.wins_one, gomoku.wins_two, gomoku.player_one) : null,
      badge: gomoku ? stateBadge(gomoku.status, gomoku.turn, gomoku.player_one) : null,
    },
    {
      id: 'dominoes',
      name: 'Dominoes',
      blurb: 'Match the numbers and be first to play all your tiles.',
      wins: dominoes ? winsLine(dominoes.wins_one, dominoes.wins_two, dominoes.player_one) : null,
      badge: dominoes ? stateBadge(dominoes.status, dominoes.turn, dominoes.player_one) : null,
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} className="text-link font-semibold">← Back</button>
        <h1 className="flex-1 text-center text-2xl font-extrabold text-ink">Mini games</h1>
      </div>

      {partnerOnline === false && (
        <p className="text-center text-xs text-muted">{partner.display_name} is offline</p>
      )}

      {total && (
        <p className="text-center text-sm text-muted">
          Combined: <span className="font-extrabold text-ink">{me.display_name} {total[0]} – {total[1]} {partner.display_name}</span>
        </p>
      )}

      <div className="max-w-sm mx-auto space-y-3">
        {rows.map((row) => (
          <button
            key={row.id}
            type="button"
            onClick={() => { onOpen(row.id) }}
            className="bg-card rounded-3xl shadow-card p-4 w-full text-left space-y-1">
            <div className="flex items-center gap-2">
              <GameThumbnail game={row.id} />
              <p className="font-semibold text-ink">{row.name}</p>
              {row.badge && (
                <span
                  className={`ml-auto shrink-0 text-xs font-bold rounded-full px-2.5 py-1 bg-coral-light text-ink ${row.badge.mine ? 'ring-2 ring-c4-gold' : ''}`}>
                  {row.badge.text}
                </span>
              )}
            </div>
            <p className="text-xs text-muted">{row.blurb}</p>
            {row.wins ? (
              <span className="inline-block px-2.5 py-1 rounded-full bg-coral-light text-sm font-extrabold text-ink">
                {row.wins}
              </span>
            ) : (
              <p className="text-sm font-bold text-muted">Not played yet →</p>
            )}
          </button>
        ))}
      </div>
    </div>
  )
}