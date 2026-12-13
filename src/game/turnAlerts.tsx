import { useState } from 'react'
import { queryClient } from '../lib/queryClient'
import { supabase } from '../lib/supabase'
import { getPushStatus, subscribeToPush } from '../lib/notifications'
import type { Profile } from '../lib/types'
import { isC4SoundEnabled, setC4SoundEnabled } from './c4Sound'

// The turn-alerts settings both mini games share: the device's chime opt-in
// (localStorage) and the push opt-in (a flag on the profile, read by the
// connect4-turn-push edge function). Turning push off keeps the subscription,
// which meal reminders still use.

export function useTurnAlerts(me: Profile) {
  // The device's turn-chime opt-in, read from localStorage on mount.
  const [soundOn, setSoundOn] = useState(() => isC4SoundEnabled())
  // Push notifications: the opt-in flag lives on the profile; these two track
  // an in-flight write and explain a failed opt-in.
  const [pushBusy, setPushBusy] = useState(false)
  const [pushNote, setPushNote] = useState<string | null>(null)
  const pushEnabled = !!me.connect4_push

  const toggleSound = () => {
    const next = !soundOn
    setSoundOn(next)
    setC4SoundEnabled(next)
  }

  // Turn push notifications on or off. Opting in first subscribes the device
  // (which may ask for permission); the flag on the profile is what the edge
  // function checks before sending a "your turn" notification.
  const togglePush = async () => {
    if (pushBusy) return
    const target = !pushEnabled
    setPushBusy(true)
    setPushNote(null)
    try {
      if (target) {
        const endpoint = await subscribeToPush(me.id).catch(() => null)
        if (!endpoint) {
          const status = await getPushStatus().catch(() => 'unsupported' as const)
          setPushNote(
            status === 'denied'
              ? 'Notifications are blocked. Allow them in your browser settings.'
              : "This device can't send notifications. On iPhone, add the app to your Home Screen (iOS 16.4 or newer).",
          )
          return
        }
      }
      const { error } = await supabase
        .from('profiles')
        .update({ connect4_push: target })
        .eq('id', me.id)
      if (error) throw error
      await queryClient.invalidateQueries({ queryKey: ['household-data'] })
    } catch {
      setPushNote('Could not save the notification setting. Try again.')
    } finally {
      setPushBusy(false)
    }
  }

  return { soundOn, toggleSound, pushEnabled, pushBusy, pushNote, togglePush }
}

interface AlertsPanelProps {
  soundOn: boolean
  pushEnabled: boolean
  pushBusy: boolean
  pushNote: string | null
  onToggleSound: () => void
  onTogglePush: () => void
}

// The two turn-alert toggles and any failed-write note, without a card around
// them. Connect Four embeds these inside its Options card; Mancala gets the
// full AlertsPanel below.
export function AlertsSection({ soundOn, pushEnabled, pushBusy, pushNote, onToggleSound, onTogglePush }: AlertsPanelProps) {
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-ink">Sound on your turn</p>
          <p className="text-xs text-muted">A soft chime. Off by default.</p>
        </div>
        <button
          type="button"
          aria-pressed={soundOn}
          onClick={onToggleSound}
          className={`shrink-0 px-4 py-1.5 rounded-xl border text-sm font-bold shadow-card ${soundOn ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
          {soundOn ? 'On' : 'Off'}
        </button>
      </div>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-ink">Notifications when the app is closed</p>
          <p className="text-xs text-muted">On iPhone: iOS 16.4 or newer, with the app added to your Home Screen.</p>
        </div>
        <button
          type="button"
          disabled={pushBusy}
          aria-pressed={pushEnabled}
          onClick={onTogglePush}
          className={`shrink-0 px-4 py-1.5 rounded-xl border text-sm font-bold shadow-card disabled:opacity-60 ${pushEnabled ? 'bg-game-accent text-white border-game-accent' : 'bg-card text-ink border-line'}`}>
          {pushEnabled ? 'On' : 'Off'}
        </button>
      </div>
      {pushNote && <p className="text-xs text-danger">{pushNote}</p>}
    </>
  )
}

// The "Turn alerts" card: sound on your turn, and notifications when the app
// is closed. Mancala renders this one directly.
export function AlertsPanel(props: AlertsPanelProps) {
  return (
    <div className="max-w-sm mx-auto bg-card rounded-3xl shadow-card border border-line p-4 space-y-3">
      <p className="text-sm font-semibold text-ink">Turn alerts</p>
      <AlertsSection {...props} />
    </div>
  )
}