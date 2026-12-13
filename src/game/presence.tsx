import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'

// Is the partner's phone connected right now? One presence channel per
// household: every signed-in device joins `household-<id>` and tracks its
// user id, and the sync event lists who is on it. The mock Supabase has no
// realtime server, so there the answer stays null and nothing is shown.

const PresenceContext = createContext<boolean | null>(null)

export function PresenceProvider({ householdId, me, partner, children }: {
  householdId: string
  me: Profile
  partner: Profile
  children: ReactNode
}) {
  const [partnerOnline, setPartnerOnline] = useState<boolean | null>(null)

  useEffect(() => {
    // The channel name is shared on purpose: presence only works when both
    // phones join the same channel, so it cannot carry a per-mount suffix.
    const channel = supabase.channel(`household-${householdId}`, {
      config: { presence: { key: me.id } },
    })
    channel.on('presence', { event: 'sync' }, () => {
      const online = Object.keys(channel.presenceState())
      setPartnerOnline(online.includes(partner.id))
    })
    channel.subscribe(async (status) => {
      if (status !== 'SUBSCRIBED') return
      try {
        await channel.track({ user_id: me.id })
      } catch {
        // The phone is offline; the partner sees that on their sync event.
      }
    })
    return () => { supabase.removeChannel(channel) }
  }, [householdId, me.id, partner.id])

  return <PresenceContext.Provider value={partnerOnline}>{children}</PresenceContext.Provider>
}

// True when the partner's phone is on the channel, false when it has left,
// and null while unknown (no realtime, or the first moments after loading).
export function usePartnerOnline(): boolean | null {
  return useContext(PresenceContext)
}

// The small floating pill the game screens show while the partner is
// disconnected; the hub puts the same words inline under its header.
export function PartnerOfflinePill({ name }: { name: string }) {
  return (
    <p className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 bg-card border border-line rounded-full px-3 py-1.5 text-xs font-bold text-muted shadow-card">
      {name} is offline
    </p>
  )
}