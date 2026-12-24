import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { fetchTicTacToeGame } from './ticTacToeApi'

// The household's shared Tic Tac Toe game, live-updated for both players.
// The channel name is unique per mount so a fast remount cannot attach
// postgres_changes callbacks to a channel that is still unsubscribing.
export function useTicTacToeGame(householdId: string | null | undefined) {
  const query = useQuery({
    queryKey: ['tic-tac-toe', householdId],
    enabled: !!householdId,
    queryFn: () => fetchTicTacToeGame(householdId!),
  })

  useEffect(() => {
    if (!householdId) return

    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['tic-tac-toe', householdId] }) }

    const channel = supabase.channel(`tic-tac-toe-${householdId}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'tic_tac_toe_games' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'tic_tac_toe_games' }, refresh)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'tic_tac_toe_games' }, refresh)
      .subscribe()

    return () => { void supabase.removeChannel(channel) }
  }, [householdId])

  return {
    game: query.data ?? null,
    loading: query.isPending,
    error: query.isError ? query.error.message : null,
  }
}