import { useQuery } from '@tanstack/react-query'
import type { Activity } from './types'
import { fetchActivityWeek } from './activitiesApi'
import { useProfile } from '../household/useProfile'

export function useActivityWeek(start: string) {
  const { profile } = useProfile()
  const householdId = profile?.household_id ?? null

  return useQuery({
    // The household id is part of the key: after switching households the old
    // household's cached activities must not show under the new one.
    queryKey: ['activities', householdId, start] as [string, string | null, string],
    enabled: !!householdId,
    queryFn: () => fetchActivityWeek(start),
  })
}
