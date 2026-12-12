import { useMancalaGame } from './useMancalaGame'
import { useConnect4Game } from './useConnect4Game'
import { combinedWins } from './gameWins'
import type { Profile } from '../lib/types'

// The mini games hub: every game the household offers, with its win tally.
// The combined score at the top adds the tallies of all games together; the
// Us page card shows the same combined number.

export type MiniGameId = 'connect4' | 'mancala'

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

  const total = combinedWins([c4, mancala], me.id, partner.id)

  const winsLine = (wins_one: number, wins_two: number, player_one: string) => {
    // Show the tally with each name beside their own number.
    const mine = player_one === me.id ? wins_one : wins_two
    const theirs = player_one === me.id ? wins_two : wins_one
    return `${me.display_name} ${mine} – ${theirs} ${partner.display_name}`
  }

  const rows: { id: MiniGameId; name: string; blurb: string; wins: string | null }[] = [
    {
      id: 'connect4',
      name: 'Connect Four',
      blurb: 'Line up four discs before your partner does.',
      wins: c4 ? winsLine(c4.wins_one, c4.wins_two, c4.player_one) : null,
    },
    {
      id: 'mancala',
      name: 'Mancala',
      blurb: 'Sow the seeds, fill your store, out-score your partner.',
      wins: mancala ? winsLine(mancala.wins_one, mancala.wins_two, mancala.player_one) : null,
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onBack} className="text-link font-semibold">← Back</button>
        <h1 className="flex-1 text-center text-2xl font-extrabold text-ink">Mini games</h1>
      </div>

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
            <p className="font-semibold text-ink">{row.name}</p>
            <p className="text-xs text-muted">{row.blurb}</p>
            <p className="text-sm font-bold text-ink">
              {row.wins ?? `Not played yet — start a game with ${partner.display_name} →`}
            </p>
          </button>
        ))}
      </div>
    </div>
  )
}