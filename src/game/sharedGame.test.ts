import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { queryClient } from '../lib/queryClient'
import { catchUp, followGame, isWaiting, type GameSource } from './sharedGame'

const fake = vi.hoisted(() => ({
  channels: [] as { change: (payload: unknown) => void; status: (status: string) => void }[],
  removed: 0,
  stamp: null as string | null,
  offline: false,
  stampsAsked: 0,
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    channel: () => {
      const made = { change: (_: unknown) => {}, status: (_: string) => {} }
      fake.channels.push(made)
      const channel = {
        on: (_event: string, _filter: unknown, change: (payload: unknown) => void) => { made.change = change; return channel },
        subscribe: (status: (status: string) => void) => { made.status = status; return channel },
      }
      return channel
    },
    removeChannel: () => { fake.removed++ },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => {
            fake.stampsAsked++
            return Promise.resolve(fake.offline
              ? { data: null, error: { message: 'offline' } }
              : { data: fake.stamp === null ? null : { updated_at: fake.stamp }, error: null })
          },
        }),
      }),
    }),
  },
}))

const PIG: GameSource = { key: 'pig', table: 'pig_games' }
const DRAW: GameSource = { key: 'draw', table: 'draw_games', alsoWatch: ['custom_words'] }
const ROW = { updated_at: '2026-12-25T12:00:00.340Z', custom_words: ['a'] }
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

let page: EventTarget & { visibilityState: string }
let downloads: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  Object.assign(fake, { channels: [], removed: 0, stamp: ROW.updated_at, offline: false, stampsAsked: 0 })
  page = Object.assign(new EventTarget(), { visibilityState: 'visible' })
  vi.stubGlobal('document', page)
  queryClient.clear()
  queryClient.setQueryData(['pig', 'hh'], ROW)
  queryClient.setQueryData(['draw', 'hh'], ROW)
  downloads = vi.spyOn(queryClient, 'invalidateQueries').mockResolvedValue(undefined)
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('followGame', () => {
  it('shares one connection between two screens, and closes it with the last', () => {
    const first = followGame(PIG, 'hh')
    const second = followGame(PIG, 'hh')
    expect(fake.channels).toHaveLength(1)
    fake.channels[0].change({ new: { updated_at: '2026-12-25T12:00:09+00:00' } })
    expect(downloads).toHaveBeenCalledTimes(1)
    first()
    expect(fake.removed).toBe(0)
    second()
    expect(fake.removed).toBe(1)
    followGame(PIG, 'hh')()
    expect(fake.channels).toHaveLength(2)
  })

  it('does not download its own move again', () => {
    const stop = followGame(PIG, 'hh')
    // The database's way of writing the same moment.
    fake.channels[0].change({ new: { updated_at: '2026-12-25T12:00:00.34+00:00' } })
    expect(downloads).not.toHaveBeenCalled()
    stop()
  })

  it('downloads a deleted row, and a watched column that changed on its own', () => {
    const stopPig = followGame(PIG, 'hh')
    fake.channels[0].change({ new: {} })
    expect(downloads).toHaveBeenCalledTimes(1)
    stopPig()
    const stopDraw = followGame(DRAW, 'hh')
    fake.channels[1].change({ new: { ...ROW, custom_words: ['a', 'b'] } })
    expect(downloads).toHaveBeenCalledTimes(2)
    fake.channels[1].change({ new: ROW })
    expect(downloads).toHaveBeenCalledTimes(2)
    stopDraw()
  })

  it('catches up after a reconnect and when the app comes back', async () => {
    const stop = followGame(PIG, 'hh')
    fake.stamp = '2026-12-25T12:00:30+00:00'
    fake.channels[0].status('SUBSCRIBED')
    await settle()
    expect(downloads).not.toHaveBeenCalled()
    fake.channels[0].status('CHANNEL_ERROR')
    fake.channels[0].status('SUBSCRIBED')
    await settle()
    expect(downloads).toHaveBeenCalledTimes(1)
    page.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(downloads).toHaveBeenCalledTimes(2)
    stop()
    page.dispatchEvent(new Event('visibilitychange'))
    await settle()
    expect(fake.stampsAsked).toBe(2)
  })
})

describe('catchUp', () => {
  it('downloads only when the row has changed', async () => {
    await catchUp(PIG, 'hh')
    expect(downloads).not.toHaveBeenCalled()
    fake.stamp = '2026-12-25T12:00:01+00:00'
    await catchUp(PIG, 'hh')
    expect(downloads).toHaveBeenCalledTimes(1)
  })

  it('stays quiet when offline, hidden or not loaded yet', async () => {
    fake.offline = true
    await catchUp(PIG, 'hh')
    page.visibilityState = 'hidden'
    await catchUp(PIG, 'hh')
    page.visibilityState = 'visible'
    await catchUp(PIG, 'other')
    expect(fake.stampsAsked).toBe(1)
    expect(downloads).not.toHaveBeenCalled()
  })
})

describe('isWaiting', () => {
  it('is true on the other turn and after the end', () => {
    const game = { player_one: 'me', turn: 0, status: 'playing', updated_at: '' }
    expect(isWaiting(null, 'me')).toBe(false)
    expect(isWaiting(game, 'me')).toBe(false)
    expect(isWaiting(game, 'you')).toBe(true)
    expect(isWaiting({ ...game, turn: 1 }, 'me')).toBe(true)
    expect(isWaiting({ ...game, status: 'finished' }, 'me')).toBe(true)
  })
})
