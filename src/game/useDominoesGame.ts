import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { fetchDominoesGame } from './dominoesApi'

// The household's shared Dominoes game, live-updated for both players. Same
// shape as useReversiGame, including the unique channel name: a channel from
// a previous mount that is still unsubscribing would be handed back by
// supabase.channel(), and adding callbacks to it throws and blanks the page.
export function useDominoesGame(householdId: string | null | undefined) {
  const query = useQuery({
    queryKey: ['dominoes', householdId],
    enabled: !!householdId,
    queryFn: () => fetchDominoesGame(householdId!),
  })

  useEffect(() => {
    if (!householdId) return

    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['dominoes', householdId] }) }

    const channel = supabase.channel(`dominoes-${householdId}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dominoes_games' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'dominoes_games' }, refresh)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'dominoes_games' }, refresh)
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [householdId])

  return {
    game: query.data ?? null,
    loading: query.isPending,
    error: query.isError ? query.error.message : null,
  }
}