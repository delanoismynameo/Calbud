import { useQuery } from '@tanstack/react-query'
import { useAuth } from '../auth/AuthProvider'
import { addDays } from '../prep/week'
import { kcalByUserDay } from './stats'
import { fetchHouseholdKcal } from './kcalApi'

// The 61 days (addDays(today, -60) to today) of household kcal, grouped with kcalByUserDay.
// One day more than the streak window: when nobody has logged today yet the streak counts
// back from yesterday, so a full 60-day streak must still fit inside the loaded days.
export function useHouseholdKcal(today: string) {
  const { session } = useAuth()

  const from = addDays(today, -60)
  const to = today

  return useQuery({
    queryKey: ['meal-logs', 'household', from, to],
    enabled: !!session,
    queryFn: async () => kcalByUserDay(await fetchHouseholdKcal(from, to)),
  })
}
