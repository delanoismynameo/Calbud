// Sends the mini game "your turn" web push (every mini game in GAMES below
// shares this function and the connect4_push opt-in). The player who just
// moved calls this right after their save succeeds; it reads the opponent's
// opt-in and subscription with the service role (rows the mover's own client
// cannot see) and sends the notification when the opponent opted in.
//
// Secrets: VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (mailto:...).
// POST { household_id: string, game?: a key of GAMES, kind?: 'gameover' } -> { sent: boolean }
// Without `kind`: the mover's "your turn" nudge (gated on the row's turn).
// With kind 'gameover': a "the game ended" nudge whose message is derived
// from the row itself (winner, tally, timeout) — never from the caller.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import webpush from 'npm:web-push@3.6.7'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
// getUser verifies the caller's JWT; the service role reads rows RLS would hide.
const authClient = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY') ?? '')
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '')

webpush.setVapidDetails(
  Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY') ?? '',
  Deno.env.get('VAPID_PRIVATE_KEY') ?? '',
)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

// Every mini game: the id the app sends (also its deep link), its table and
// the name the notification shows. A new game only needs a line here.
const GAMES: Record<string, { table: string; name: string }> = {
  connect4: { table: 'connect4_games', name: 'Connect Four' },
  mancala: { table: 'mancala_games', name: 'Mancala' },
  pig: { table: 'pig_games', name: 'Pig' },
  'meal-match': { table: 'meal_match_games', name: 'Meal Match' },
  reversi: { table: 'reversi_games', name: 'Reversi' },
  dots: { table: 'dots_games', name: 'Dots & Boxes' },
  'tic-tac-toe': { table: 'tic_tac_toe_games', name: 'Tic Tac Toe' },
  gomoku: { table: 'gomoku_games', name: 'Gomoku' },
  dominoes: { table: 'dominoes_games', name: 'Dominoes' },
  bank: { table: 'bank_games', name: 'Bank' },
  draw: { table: 'draw_games', name: 'Draw & Guess' },
}

interface GameRow {
  player_one: string
  turn: number
  status: string
  winner: number | null
  wins_one: number
  wins_two: number
}

// Same push services as the push_subscriptions check constraint (migration 20261103000001).
const PUSH_HOST = /^(fcm\.googleapis\.com|web\.push\.apple\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/

function isPushEndpoint(endpoint: unknown): boolean {
  if (typeof endpoint !== 'string') return false
  try {
    const url = new URL(endpoint)
    return url.protocol === 'https:' && !url.username && !url.port && PUSH_HOST.test(url.hostname)
  } catch {
    return false
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' })

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: { user } } = await authClient.auth.getUser(token)
  if (!user) return reply(401, { error: 'Sign in first' })

  let body: { household_id?: unknown; game?: unknown; kind?: unknown }
  try { body = await req.json() } catch { return reply(400, { error: 'Send JSON' }) }
  const householdId = typeof body.household_id === 'string' ? body.household_id : ''
  if (!householdId) return reply(400, { error: 'Send household_id' })
  // Shared by the mini games: each game reads its own table; anything else is
  // Connect Four (the default, so older clients keep working).
  const game = typeof body.game === 'string' && Object.hasOwn(GAMES, body.game) ? body.game : 'connect4'
  const { table, name: gameName } = GAMES[game]
  const kind = body.kind === 'gameover' ? 'gameover' : undefined

  const { data: gameData } = await admin
    .from(table)
    .select('player_one, turn, status, winner, wins_one, wins_two')
    .eq('household_id', householdId)
    .maybeSingle()
  const active = gameData as GameRow | null
  if (!active) return reply(404, { error: 'No game for this household' })

  // Only a member of the household may trigger it.
  const { data: memberRows } = await admin.from('profiles').select('id, display_name').eq('household_id', householdId)
  const members = (memberRows ?? []) as { id: string; display_name: string | null }[]
  const memberIds: string[] = members.map((m) => m.id)
  if (!memberIds.includes(user.id)) return reply(403, { error: 'Not in this household' })
  // The mover's name goes in the body, so the nudge reads "Alex moved — your
  // turn!" instead of a bare "It's your turn!".
  const moverName = members.find((m) => m.id === user.id)?.display_name || 'Your partner'

  // The opponent is the other player; work out which turn index they hold.
  const isPlayerOne = user.id === active.player_one
  const opponentId = isPlayerOne ? memberIds.find((id) => id !== user.id) : active.player_one
  if (!opponentId) return reply(400, { error: 'No opponent in this household' })

  // What the notification says. A gameover message is derived from the row
  // (winner, tally, timeout) so a caller can never dress it up; the turn
  // nudge keeps its original gate on the row's turn.
  let payload: { title: string; body: string }
  if (kind === 'gameover') {
    if (active.status === 'playing') return reply(200, { sent: false })
    const otherMemberId = members.find((m) => m.id !== active.player_one)?.id
    const winnerId = active.winner === 0 ? active.player_one : otherMemberId
    const winnerName = members.find((m) => m.id === winnerId)?.display_name || 'Your partner'
    if (active.winner === null) {
      payload = { title: gameName, body: `It's a draw in ${gameName}!` }
    } else if (active.status === 'timeout') {
      payload = { title: gameName, body: `${winnerName} won ${gameName} on time!` }
    } else {
      const tally = active.winner === 0
        ? `${active.wins_one}–${active.wins_two}`
        : `${active.wins_two}–${active.wins_one}`
      payload = { title: gameName, body: `${winnerName} won ${gameName} ${tally}!` }
    }
  } else {
    const opponentTurn = isPlayerOne ? 1 : 0
    if (active.status !== 'playing' || active.turn !== opponentTurn) return reply(200, { sent: false })
    payload = { title: gameName, body: `${moverName} moved — your turn!` }
  }

  // Only send when the opponent opted in to mini game turn pushes (the same
  // connect4_push flag covers every game).
  const { data: opponentProfile } = await admin.from('profiles').select('connect4_push').eq('id', opponentId).maybeSingle()
  const opponent = opponentProfile as { connect4_push: boolean } | null
  if (!opponent?.connect4_push) return reply(200, { sent: false })

  const { data: subRow } = await admin.from('push_subscriptions').select('subscription').eq('user_id', opponentId).maybeSingle()
  const subscription = (subRow as { subscription: webpush.PushSubscription } | null)?.subscription
  if (!subscription || !isPushEndpoint(subscription.endpoint)) return reply(200, { sent: false })

  try {
    await webpush.sendNotification(
      subscription,
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        // Deep link: the service worker opens this fragment inside the app
        // (it lives under a base path, so a relative fragment is the only
        // portability-safe choice).
        data: { url: `#/us?game=${game}` },
      }),
      { TTL: 3600 },
    )
    return reply(200, { sent: true })
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode
    if (status === 404 || status === 410) {
      // The phone dropped this subscription: forget it.
      await admin.from('push_subscriptions').delete().eq('user_id', opponentId)
    } else {
      console.error(`${gameName} push to ${opponentId} failed:`, e)
    }
    return reply(200, { sent: false })
  }
})