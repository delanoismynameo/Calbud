import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { isC4SoundEnabled, setC4SoundEnabled, unlockAudio, playTurnChime, playDropThud, playSeedTick, playWinJingle, playLoseTone, playTimeoutTone } from './c4Sound'

// Vitest runs in a Node environment, so give the module a minimal browser
// localStorage to exercise the opt-in round-trip.
describe('Connect Four turn chime', () => {
  const store = new Map<string, string>()

  beforeEach(() => {
    store.clear()
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value) },
      },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('is off until the user opts in', () => {
    expect(isC4SoundEnabled()).toBe(false)
  })

  it('remembers turning the chime on and off', () => {
    setC4SoundEnabled(true)
    expect(isC4SoundEnabled()).toBe(true)
    setC4SoundEnabled(false)
    expect(isC4SoundEnabled()).toBe(false)
  })

  it('does not throw when Web Audio is unavailable', () => {
    expect(() => unlockAudio()).not.toThrow()
    expect(() => playTurnChime()).not.toThrow()
    expect(() => playDropThud()).not.toThrow()
    expect(() => playSeedTick()).not.toThrow()
    expect(() => playWinJingle()).not.toThrow()
    expect(() => playLoseTone()).not.toThrow()
    expect(() => playTimeoutTone()).not.toThrow()
  })
})