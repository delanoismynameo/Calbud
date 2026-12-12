import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { fetchMancalaGame } from './mancalaApi'

// The household's shared Mancala game, live-updated for both players.
// Same shape as useConnect4Game, including the unique channel name: a channel
// from a previous mount that is still unsubscribing would be handed back by
// supabase.channel(), and adding callbacks to it throws and blanks the page.
export function useMancalaGame(householdId: string | null | undefined) {
  const query = useQuery({
    queryKey: ['mancala', householdId],
    enabled: !!householdId,
    queryFn: () => fetchMancalaGame(householdId!),
  })

  useEffect(() => {
    if (!householdId) return

    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['mancala', householdId] }) }

    const channel = supabase.channel(`mancala-${householdId}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mancala_games' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'mancala_games' }, refresh)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'mancala_games' }, refresh)
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [householdId])

  return {
    game: query.data ?? null,
    loading: query.isPending,
    error: query.isError ? query.error.message : null,
  }
}