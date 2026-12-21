import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { fetchMealMatchGame } from './mealMatchApi'

// The household's shared Meal Match game, live-updated for both players.
// The channel name is unique per mount so a fast remount cannot attach
// callbacks to an old channel that is still unsubscribing.
export function useMealMatchGame(householdId: string | null | undefined) {
  const query = useQuery({
    queryKey: ['meal-match', householdId],
    enabled: !!householdId,
    queryFn: () => fetchMealMatchGame(householdId!),
  })

  useEffect(() => {
    if (!householdId) return
    const refresh = () => { void queryClient.invalidateQueries({ queryKey: ['meal-match', householdId] }) }
    const channel = supabase.channel(`meal-match-${householdId}-${crypto.randomUUID()}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'meal_match_games' }, refresh)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'meal_match_games' }, refresh)
      .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'meal_match_games' }, refresh)
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [householdId])

  return {
    game: query.data ?? null,
    loading: query.isPending,
    error: query.isError ? query.error.message : null,
  }
}
