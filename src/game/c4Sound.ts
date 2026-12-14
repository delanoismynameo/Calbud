// The mini games' sounds — the "your turn" chime, the drop thud, the seed
// tick, the win/loss jingles — plus this device's opt-in.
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

/** A short low thud for a disc landing (Connect Four). Same opt-in as the
    chime; the caller checks it first. No-op if audio was never unlocked. */
export function playDropThud(): void {
  const audio = getAudio()
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  // A triangle wave sliding from low-mid down to deep, fading fast: a
  // wooden "tok" rather than a beep.
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(190, start)
  osc.frequency.exponentialRampToValueAtTime(70, start + 0.09)
  osc.connect(gain)
  gain.connect(audio.destination)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(0.25, start + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12)
  osc.start(start)
  osc.stop(start + 0.13)
}

/** A short rising arpeggio for winning. Same opt-in as the chime; the
    caller checks it first. No-op if audio was never unlocked. */
export function playWinJingle(): void {
  const audio = getAudio()
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  // Three quick sine notes climbing C5-E5-G5, the last one held a little.
  const notes = [523.25, 659.25, 783.99]
  notes.forEach((freq, i) => {
    const at = start + i * 0.12
    const hold = i === notes.length - 1 ? 0.1 : 0
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    osc.connect(gain)
    gain.connect(audio.destination)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.16, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12 + hold)
    osc.start(at)
    osc.stop(at + 0.14 + hold)
  })
}

/** A gentle falling two-note for losing. Same opt-in as the chime; the
    caller checks it first. No-op if audio was never unlocked. */
export function playLoseTone(): void {
  const audio = getAudio()
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  // Two soft sine notes stepping down (G4 then E4), unhurried.
  const notes = [392, 329.63]
  notes.forEach((freq, i) => {
    const at = start + i * 0.18
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'sine'
    osc.frequency.value = freq
    osc.connect(gain)
    gain.connect(audio.destination)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.14, at + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.16)
    osc.start(at)
    osc.stop(at + 0.18)
  })
}

/** A short low double buzz for a timeout: distinct from the soft losing
    tone, so a clock running out does not sound like simply losing. Same
    opt-in as the chime; the caller checks it first. No-op if audio was
    never unlocked. */
export function playTimeoutTone(): void {
  const audio = getAudio()
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  // Two short square-wave buzzes (A3 then F3), each fading fast: a clock
  // warning rather than a melody.
  const notes = [220, 174.61]
  notes.forEach((freq, i) => {
    const at = start + i * 0.18
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'square'
    osc.frequency.value = freq
    osc.connect(gain)
    gain.connect(audio.destination)
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.12, at + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12)
    osc.start(at)
    osc.stop(at + 0.13)
  })
}

/** A tiny tick for one marble landing (Mancala sow). Same opt-in as the
    chime; the caller checks it first. No-op if audio was never unlocked. */
export function playSeedTick(): void {
  const audio = getAudio()
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'sine'
  osc.frequency.value = 1150
  osc.connect(gain)
  gain.connect(audio.destination)
  gain.gain.setValueAtTime(0.0001, start)
  gain.gain.exponentialRampToValueAtTime(0.12, start + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.05)
  osc.start(start)
  osc.stop(start + 0.06)
}