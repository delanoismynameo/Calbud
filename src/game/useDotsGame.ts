import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { fetchDotsGame } from './dotsApi'

// The household's shared Dots and Boxes game, live-updated for both players.
// Same shape as useReversiGame, including the unique channel name: a channel
// from a previous mount that is still unsubscribing would be handed back by
// supabase.channel(), and adding callbacks to it throws and blanks the page.
export function useDotsGame(householdId: string | null | undefined) {
  const query = useQuery({
    queryKey: ['dots', householdId],
    enabled: !!householdId,
    queryFn: () => fetchDotsGame(householdId!),
  })

  useEffect(() => {
    if (!householdId) return

    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['dots', householdId] }) }

    const channel = supabase.channel(`dots-${householdId}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dots_games' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'dots_games' }, refresh)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'dots_games' }, refresh)
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [householdId])

  return {
    game: query.data ?? null,
    loading: query.isPending,
    error: query.isError ? query.error.message : null,
  }
}
