import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The PWA service worker (public/push-sw.js, inlined into the worker by
// workbox) decides which pushes become system notifications. The mini game
// "your turn" nudges promise "notifications when the app is closed": a Calbud
// window that is already open means the player sees the turn on screen, so
// the nudge must stay quiet. Meal reminders carry no deep link and keep
// notifying even with the app open.

const source = readFileSync(new URL('../../public/push-sw.js', import.meta.url), 'utf-8')

interface Client {
  url: string
  focus?: () => Promise<void>
  navigate?: (url: string) => Promise<void>
}

interface Shown {
  title: string
  options: { body?: string; data?: { url?: string } }
}

// Load the worker script against a fake `self` and return the notifications
// it showed plus a way to fire a push event at it.
function loadPushSw(openClients: Client[]) {
  const handlers: Record<string, (event: unknown) => void> = {}
  const shown: Shown[] = []
  const fakeSelf = {
    addEventListener: (type: string, fn: (event: unknown) => void) => { handlers[type] = fn },
    registration: {
      scope: 'https://calbud.test/Calbud/',
      showNotification: async (title: string, options: Shown['options']) => { shown.push({ title, options }) },
    },
    clients: {
      matchAll: async () => openClients,
      openWindow: async () => undefined,
    },
  }
  // The worker talks to the global `self`; hand it the fake one.
  new Function('self', source)(fakeSelf)
  const firePush = (payload: unknown): Promise<void> => {
    let pending: Promise<void> = Promise.resolve()
    handlers.push({
      data: { json: async () => payload },
      waitUntil: (promise: Promise<void>) => { pending = promise },
    })
    return pending
  }
  return { shown, firePush }
}

// The connect4-turn-push edge function sends a deep link in data.url; the
// meal-reminder-scheduler sends title and body only.
const GAME_NUDGE = { title: 'Connect Four', body: 'Alex moved — your turn!', data: { url: '#/us?game=connect4' } }
const MEAL_PUSH = { title: 'Meal reminder', body: 'Time to log your meal.' }
const OPEN_WINDOW: Client[] = [{ url: 'https://calbud.test/Calbud/' }]

describe('push-sw', () => {
  it('stays quiet on a game nudge while a Calbud window is open', async () => {
    const { shown, firePush } = loadPushSw(OPEN_WINDOW)
    await firePush(GAME_NUDGE)
    expect(shown).toHaveLength(0)
  })

  it('shows a game nudge when no window is open, with its deep link', async () => {
    const { shown, firePush } = loadPushSw([])
    await firePush(GAME_NUDGE)
    expect(shown).toHaveLength(1)
    expect(shown[0].title).toBe('Connect Four')
    // The edge function nests the fragment under data.url; the notification
    // must carry it so a tap lands on the game screen.
    expect(shown[0].options.data?.url).toBe('#/us?game=connect4')
  })

  it('still shows meal reminders while the app is open', async () => {
    const { shown, firePush } = loadPushSw(OPEN_WINDOW)
    await firePush(MEAL_PUSH)
    expect(shown).toHaveLength(1)
    expect(shown[0].title).toBe('Meal reminder')
  })
})