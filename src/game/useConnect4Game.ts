import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { fetchConnect4Game } from './connect4Api'

// The household's shared Connect Four game, live-updated for both players.
export function useConnect4Game(householdId: string | null | undefined) {
  const query = useQuery({
    queryKey: ['connect4', householdId],
    enabled: !!householdId,
    queryFn: () => fetchConnect4Game(householdId!),
  })

  useEffect(() => {
    if (!householdId) return

    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['connect4', householdId] }) }

    const channel = supabase
      .channel(`connect4-${householdId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'connect4_games' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'connect4_games' }, refresh)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'connect4_games' }, refresh)
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [householdId])

  return {
    game: query.data ?? null,
    loading: query.isPending,
    error: query.isError ? query.error.message : null,
  }
}