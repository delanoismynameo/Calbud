import { useQuery, useMutation } from '@tanstack/react-query'
import type { GroceryItem } from './grocery'
import { groceryKey, groceryList } from './grocery'
import { fetchGroceryExtras, deleteGroceryExtra, fetchGroceryTicks, addGroceryTicks, removeGroceryTick, clearGroceryTicks } from './groceryApi'
import { supabase } from '../lib/supabase'
import { queryClient } from '../lib/queryClient'
import { useProfile } from '../household/useProfile'

export function useGroceryExtras(weekStart: string) {
  const { profile } = useProfile()
  const householdId = profile?.household_id ?? null

  return useQuery({
    queryKey: ['grocery-extras', householdId, weekStart] as [string, string | null, string],
    enabled: !!householdId,
    queryFn: () => fetchGroceryExtras(householdId!, weekStart),
  })
}

export function useGroceryTicks(weekStart: string) {
  const { profile } = useProfile()
  const householdId = profile?.household_id ?? null

  return useQuery({
    queryKey: ['grocery-ticks', householdId, weekStart] as [string, string | null, string],
    enabled: !!householdId,
    queryFn: () => fetchGroceryTicks(householdId!, weekStart),
  })
}

// Sends only the added items to add_grocery_extras(): the database adds each
// one to the caller's own household in a single step, so two people adding at
// the same moment cannot overwrite each other and a just-deleted item cannot
// come back through a stale merge. The keys are the table's merge keys.
export async function addGroceryExtrasRpc(weekStart: string, added: GroceryItem[]): Promise<void> {
  if (added.length === 0) return
  // groceryList makes 'cup' and 'cups' the same unit, so they land on one line.
  const items = groceryList([added]).map(i => ({
    key: groceryKey(i),
    name: i.name,
    qty: i.qty,
    unit: i.unit,
  }))
  const { error } = await supabase.rpc('add_grocery_extras', { p_week_start: weekStart, p_items: items })
  if (error) throw new Error(error.message)
}

export function useAddGroceryExtras(weekStart: string) {
  const { profile } = useProfile()
  const householdId = profile?.household_id ?? null

  return useMutation({
    mutationFn: async (added: GroceryItem[]) => {
      if (!householdId) throw new Error('Join or create a household first.')
      await addGroceryExtrasRpc(weekStart, added)
    },
    onSuccess: async () => {
      if (!householdId) return
      void queryClient.invalidateQueries({ queryKey: ['grocery-extras', householdId, weekStart] })
    },
  })
}

export function useRemoveGroceryExtra(weekStart: string) {
  const { profile } = useProfile()
  const householdId = profile?.household_id ?? null

  return useMutation({
    mutationFn: async (key: string) => {
      if (!householdId) throw new Error('Join or create a household first.')
      await deleteGroceryExtra(householdId, weekStart, key)
    },
    onSuccess: async () => {
      if (!householdId) return
      void queryClient.invalidateQueries({ queryKey: ['grocery-extras', householdId, weekStart] })
    },
  })
}

export function useToggleGroceryTick(weekStart: string) {
  const { profile } = useProfile()
  const householdId = profile?.household_id ?? null

  return useMutation({
    mutationFn: async ({ key, ticked }: { key: string; ticked: boolean }) => {
      if (!householdId) throw new Error('Join or create a household first.')
      if (ticked) {
        await addGroceryTicks(householdId, weekStart, [key])
      } else {
        await removeGroceryTick(householdId, weekStart, key)
      }
    },
    onMutate: async ({ key, ticked }) => {
      if (!householdId) return null
      await queryClient.cancelQueries({ queryKey: ['grocery-ticks', householdId, weekStart] })
      const previous = queryClient.getQueryData<string[]>(['grocery-ticks', householdId, weekStart]) ?? []
      const updated = ticked ? [...previous, key] : previous.filter(k => k !== key)
      queryClient.setQueryData(['grocery-ticks', householdId, weekStart], updated)
      return { previous } as { previous: string[] }
    },
    onError: (_err, __, context) => {
      if (context?.previous && householdId) {
        queryClient.setQueryData(['grocery-ticks', householdId, weekStart], context.previous)
      }
    },
    onSettled: async () => {
      if (!householdId) return
      void queryClient.invalidateQueries({ queryKey: ['grocery-ticks', householdId, weekStart] })
    },
  })
}

export function useSetGroceryTicks(weekStart: string) {
  const { profile } = useProfile()
  const householdId = profile?.household_id ?? null

  return useMutation({
    mutationFn: async (keys: string[]) => {
      if (!householdId) throw new Error('Join or create a household first.')
      await addGroceryTicks(householdId, weekStart, keys)
    },
    onSuccess: async () => {
      if (!householdId) return
      void queryClient.invalidateQueries({ queryKey: ['grocery-ticks', householdId, weekStart] })
    },
  })
}

export function useClearGroceryTicks(weekStart: string) {
  const { profile } = useProfile()
  const householdId = profile?.household_id ?? null

  return useMutation({
    mutationFn: async () => {
      if (!householdId) throw new Error('Join or create a household first.')
      await clearGroceryTicks(householdId, weekStart)
    },
    onSuccess: async () => {
      if (!householdId) return
      void queryClient.invalidateQueries({ queryKey: ['grocery-ticks', householdId, weekStart] })
    },
  })
}
