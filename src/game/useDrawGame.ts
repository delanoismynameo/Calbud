import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { fetchDrawGame, fetchDrawStamp, saveDrawGame, type DrawGame } from './drawApi'
import { isDrawState } from './drawRules'

const CATCH_UP_MS = 8000

const keyOf = (householdId: string) => ['draw', householdId]
const cached = (householdId: string) => queryClient.getQueryData<DrawGame | null>(keyOf(householdId))
const refetch = (householdId: string) => queryClient.invalidateQueries({ queryKey: keyOf(householdId) })
// The database and the phone write the same moment differently.
const sameMoment = (a: string | null, b: string | null) => a === b || (a !== null && b !== null && Date.parse(a) === Date.parse(b))

// Live updates can get lost, mostly on a phone that slept or changed networks.
// Asks only when the row last changed, and downloads it if this phone is behind.
async function catchUp(householdId: string) {
  if (document.visibilityState !== 'visible' || cached(householdId) === undefined) return
  try {
    const stamp = await fetchDrawStamp(householdId)
    if (!sameMoment(stamp, cached(householdId)?.updated_at ?? null)) await refetch(householdId)
  } catch {
    // Offline: the next check tries again.
  }
}

// A phone hears about its own moves too. Those are on the screen already.
function isKnown(householdId: string, row: Partial<DrawGame>): boolean {
  const now = cached(householdId)
  return !!now && row.updated_at !== undefined && sameMoment(row.updated_at, now.updated_at) &&
    (row.custom_words === undefined || JSON.stringify(row.custom_words) === JSON.stringify(now.custom_words))
}

// The Us page and the game screen both follow the game. They share one
// connection, so each change is downloaded once.
const followers = new Map<string, { count: number; stop: () => void }>()

function follow(householdId: string): () => void {
  let entry = followers.get(householdId)
  if (!entry) {
    // The unique name matters: a channel from a previous mount that is still
    // unsubscribing would be handed back by supabase.channel(), and adding
    // callbacks to it throws and blanks the page.
    const channel = supabase.channel(`draw-${householdId}-${crypto.randomUUID()}`)
      .on<DrawGame>('postgres_changes', { event: '*', schema: 'public', table: 'draw_games' }, (change) => {
        if (!isKnown(householdId, change.new)) void refetch(householdId)
      })
      // Also runs after a reconnect, when changes may have been missed.
      .subscribe((status) => { if (status === 'SUBSCRIBED') void catchUp(householdId) })
    const onVisible = () => { void catchUp(householdId) }
    document.addEventListener('visibilitychange', onVisible)
    entry = {
      count: 0,
      stop: () => {
        document.removeEventListener('visibilitychange', onVisible)
        void supabase.removeChannel(channel)
      },
    }
    followers.set(householdId, entry)
  }
  const mine = entry
  mine.count++
  return () => {
    mine.count--
    if (mine.count > 0) return
    followers.delete(householdId)
    mine.stop()
  }
}

// The household's shared Draw & Guess game, live-updated for both players.
export function useDrawGame(householdId: string | null | undefined) {
  const query = useQuery({
    queryKey: ['draw', householdId],
    enabled: !!householdId,
    queryFn: () => fetchDrawGame(householdId!),
    // catchUp does this without downloading the drawing each time.
    refetchOnWindowFocus: false,
  })

  useEffect(() => (householdId ? follow(householdId) : undefined), [householdId])

  return {
    game: query.data ?? null,
    loading: query.isPending,
    error: query.isError ? query.error.message : null,
  }
}

// While waiting for the partner with the game open, a small check now and
// then, so a lost live update never leaves the screen stuck.
export function useDrawCatchUp(householdId: string, waiting: boolean) {
  useEffect(() => {
    if (!waiting) return
    const id = window.setInterval(() => { void catchUp(householdId) }, CATCH_UP_MS)
    return () => { window.clearInterval(id) }
  }, [householdId, waiting])
}

// Shows a move at once and saves it behind the screen. A failed save puts the
// old state back and looks up what the row holds now.
export async function playDrawMove(next: DrawGame): Promise<void> {
  const { household_id: householdId } = next
  await queryClient.cancelQueries({ queryKey: keyOf(householdId) })
  const before = cached(householdId) ?? null
  queryClient.setQueryData(keyOf(householdId), next)
  try {
    await saveDrawGame(isDrawState(before) ? before : null, next)
  } catch (error) {
    queryClient.setQueryData(keyOf(householdId), before)
    void refetch(householdId)
    throw error
  }
}
