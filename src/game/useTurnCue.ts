import { useEffect, useRef, useState } from 'react'
import { shouldBuzz, type Player } from './connect4'
import { isC4SoundEnabled, playTurnChime } from './c4Sound'

// Cue when the turn passes to THIS phone: vibrate (Android only — WebKit
// never shipped the Vibration API), pulse the status pill (every device) and
// chime if the sound opt-in is on. No cue on the first load — only when the
// turn actually changes hands. `isBlocked` (Mancala) holds the cue back while
// the opponent's move animation is still flying, so the pulse lands when the
// board swaps in rather than before the seeds have moved.
// Returns [pulsing, clearPulse]: call clearPulse from the pill's
// onAnimationEnd so the next cue can restart the animation.
export function useTurnCue(
  turn: Player | null,
  myPlayer: Player,
  playing: boolean,
  isBlocked?: () => boolean,
): [boolean, () => void] {
  const [pulsing, setPulsing] = useState(false)
  const prevTurn = useRef<Player | null>(null)
  useEffect(() => {
    if (isBlocked?.()) return
    if (playing && turn !== null && turn === myPlayer && shouldBuzz(prevTurn.current, turn)) {
      navigator.vibrate?.(80)
      setPulsing(true)
      if (isC4SoundEnabled()) playTurnChime()
    }
    prevTurn.current = turn
  }, [turn, myPlayer, playing, isBlocked])
  const clearPulse = () => { setPulsing(false) }
  return [pulsing, clearPulse]
}