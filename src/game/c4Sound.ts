// The "your turn" chime for Connect Four, plus this device's opt-in.
//
// Browsers block audio until the page sees a user gesture, so the game calls
// unlockAudio() from a tap (a disc drop or New game). iOS needs the
// AudioContext created and resumed inside that gesture; after that,
// playTurnChime() can run whenever the turn passes. Everything here is a
// no-op when Web Audio or storage is unavailable, so old browsers and tests
// stay safe.

const SOUND_KEY = 'calbud-c4-sound'

/** Is the turn chime turned on for this device? Off until the user opts in. */
export function isC4SoundEnabled(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) === 'on'
  } catch {
    return false
  }
}

/** Remember whether the user wants the turn chime on this device. */
export function setC4SoundEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off')
  } catch {
    // Storage can be unavailable (private mode); the chime just stays off.
  }
}

let ctx: AudioContext | null = null

function getAudio(): AudioContext | null {
  if (typeof AudioContext === 'undefined') return null
  if (!ctx) ctx = new AudioContext()
  return ctx
}

/** Call from a user gesture (a disc drop) so audio is allowed to play later. */
export function unlockAudio(): void {
  const audio = getAudio()
  if (!audio) return
  if (audio.state === 'suspended') void audio.resume()
  // One silent sample: this is what fully unlocks audio on iOS.
  const source = audio.createBufferSource()
  source.buffer = audio.createBuffer(1, 1, 22050)
  source.connect(audio.destination)
  source.start(0)
}

/** A soft two-note chime for "your turn". No-op if audio was never unlocked. */
export function playTurnChime(): void {
  const audio = getAudio()
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  // Two quick sine notes (E5 then A5), each fading in and out softly.
  const notes = [659.25, 880]
  notes.forEach((freq, i) => {
    const at = start + i * 0.14
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    osc.connect(gain)
    gain.connect(audio.destination)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.18, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.13)
    osc.start(at)
    osc.stop(at + 0.14)
  })
}