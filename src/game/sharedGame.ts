import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'

// Keeps a household's shared game row in step on both phones. Every mini game
// uses this; each has one row per household in its own table.

export interface GameSource {
  // The query key, also used in the channel name.
  key: string
  table: string
  // Columns that can change without a new updated_at.
  alsoWatch?: readonly string[]
}

interface SharedRow {
  player_one: string
  turn: number
  status: string
  updated_at: string
}

const CATCH_UP_MS = 8000

type Columns = Record<string, unknown>
const cached = (source: GameSource, householdId: string) => queryClient.getQueryData<Columns | null>([source.key, householdId])
const refetch = (source: GameSource, householdId: string) => queryClient.invalidateQueries({ queryKey: [source.key, householdId] })

// The database and the phone write the same moment differently.
function sameMoment(a: unknown, b: unknown): boolean {
  return a === b || (typeof a === 'string' && typeof b === 'string' && Date.parse(a) === Date.parse(b))
}

// Live updates can get lost, mostly on a phone that slept or changed networks.
// Asks only when the row last changed, and downloads it if this phone is behind.
export async function catchUp(source: GameSource, householdId: string): Promise<void> {
  if (document.visibilityState !== 'visible' || cached(source, householdId) === undefined) return
  const { data, error } = await supabase
    .from(source.table)
    .select('updated_at')
    .eq('household_id', householdId)
    .maybeSingle()
  // Offline: the next check tries again.
  if (error) return
  if (!sameMoment(data?.updated_at ?? null, cached(source, householdId)?.updated_at ?? null)) await refetch(source, householdId)
}

// A phone hears about its own moves too. Those are on the screen already.
function isKnown(source: GameSource, householdId: string, row: Columns): boolean {
  const now = cached(source, householdId)
  return !!now && row.updated_at !== undefined && sameMoment(row.updated_at, now.updated_at) &&
    (source.alsoWatch ?? []).every((column) => row[column] === undefined || JSON.stringify(row[column]) === JSON.stringify(now[column]))
}

// The Us page and the game screen both follow a game. They share one
// connection, so each change is downloaded once.
const followers = new Map<string, { count: number; stop: () => void }>()

export function followGame(source: GameSource, householdId: string): () => void {
  const id = `${source.key}-${householdId}`
  let entry = followers.get(id)
  if (!entry) {
    let joined = false
    // The unique name matters: a channel from a previous mount that is still
    // unsubscribing would be handed back by supabase.channel(), and adding
    // callbacks to it throws and blanks the page.
    const channel = supabase.channel(`${id}-${crypto.randomUUID()}`)
      .on<Columns>('postgres_changes', { event: '*', schema: 'public', table: source.table }, (change) => {
        if (!isKnown(source, householdId, change.new)) void refetch(source, householdId)
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') return
        // Joined again after a lost connection: changes may have been missed.
        if (joined) void catchUp(source, householdId)
        joined = true
      })
    const onVisible = () => { void catchUp(source, householdId) }
    document.addEventListener('visibilitychange', onVisible)
    entry = {
      count: 0,
      stop: () => {
        document.removeEventListener('visibilitychange', onVisible)
        void supabase.removeChannel(channel)
      },
    }
    followers.set(id, entry)
  }
  const mine = entry
  mine.count++
  return () => {
    mine.count--
    if (mine.count > 0) return
    followers.delete(id)
    mine.stop()
  }
}

// The household's shared row of one game, live-updated for both players.
export function useSharedGame<T>(source: GameSource, householdId: string | null | undefined, fetchGame: (householdId: string) => Promise<T | null>) {
  const query = useQuery({
    queryKey: [source.key, householdId],
    enabled: !!householdId,
    queryFn: () => fetchGame(householdId!),
    // catchUp does this without downloading the row each time.
    refetchOnWindowFocus: false,
  })

  useEffect(() => (householdId ? followGame(source, householdId) : undefined), [source, householdId])

  return {
    game: query.data ?? null,
    loading: query.isPending,
    error: query.isError ? query.error.message : null,
  }
}

// True when the next change has to come from the other phone: their move, or
// maybe a new game after this one ended.
export function isWaiting(game: SharedRow | null, myId: string): boolean {
  if (!game) return false
  return game.status !== 'playing' || game.turn !== (game.player_one === myId ? 0 : 1)
}

// While a game screen waits for the other phone, a small check now and then,
// so a lost live update never leaves the screen stuck.
export function useCatchUp(source: GameSource, householdId: string, waiting: boolean) {
  useEffect(() => {
    if (!waiting) return
    const id = window.setInterval(() => { void catchUp(source, householdId) }, CATCH_UP_MS)
    return () => { window.clearInterval(id) }
  }, [source, householdId, waiting])
}
