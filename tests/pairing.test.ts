import { beforeEach, expect, it, vi } from 'vitest'
import { encodePairing, PAIRING_URL, type PairingPayload } from '@shared/remote/pairing'

type Say = (state: { state: string; code?: string; reason?: string }) => void
const host = vi.hoisted(() => ({
  pair: (async () => null) as (p: unknown, say: Say, signal: AbortSignal) => Promise<string | null>,
  redeem: (async () => ({ ok: false, reason: 'not_found' })) as (o: {
    code: string
  }) => Promise<unknown>,
}))
vi.mock('@/core/net/hosts', () => ({
  pairWith: (p: unknown, say: Say, signal: AbortSignal) => host.pair(p, say, signal),
}))
vi.mock('@shared/remote/short-pairing', () => ({
  redeemShortPairingCode: (o: { code: string }) => host.redeem(o),
}))
const { pairAgain, pairFrom, reads, stopPairing, usePairing } = await import('@/core/pairing')

const payload: PairingPayload = {
  version: 1,
  hostKey: new Uint8Array(32).fill(7),
  secret: new Uint8Array(32).fill(9),
  addresses: [{ host: '192.0.2.4', port: 4100 }],
}
const link = `${PAIRING_URL}#${encodePairing(payload)}`
const now = () => usePairing.getState()
const settled = () => new Promise((done) => setTimeout(done))

beforeEach(stopPairing)

it('goes from a link to the computer, by way of the code both show', async () => {
  let accept = (_: string) => {}
  host.pair = (_, say) => {
    say({ state: 'connecting' })
    say({ state: 'waiting', code: '482913' })
    return new Promise((done) => (accept = done))
  }
  pairFrom(` ${link}\n`)
  await settled()
  expect(now()).toEqual({ at: 'waiting', code: '482913' })
  accept('mac')
  await settled()
  expect(now()).toEqual({ at: 'done', hostId: 'mac' })
})

it('looks a typed code up before it pairs', async () => {
  const asked: string[] = []
  host.redeem = async ({ code }) => (asked.push(code), { ok: true, link, expiresAt: 0 })
  host.pair = async () => 'mac'
  pairFrom('k7m9 p4x2')
  await settled()
  expect(asked).toEqual(['K7M9-P4X2'])
  expect(now()).toEqual({ at: 'done', hostId: 'mac' })
  host.redeem = async () => ({ ok: false, reason: 'rate_limited' })
  pairFrom('K7M9-P4X2')
  await settled()
  expect(now()).toEqual({ at: 'failed', why: 'too_often' })
})

it('says that a text is no code, and asks nobody', () => {
  host.pair = async () => expect.unreachable()
  for (const text of ['hello', 'https://example.com/pair#x', '']) {
    expect(reads(text)).toBe(false)
    pairFrom(text)
    expect(now()).toEqual({ at: 'look', wrong: true })
  }
})

it('hears nothing more from a try that was cancelled', async () => {
  let say: Say = () => {}
  let accept = (_: string) => {}
  host.pair = (_, tell, signal) => {
    say = tell
    expect(signal.aborted).toBe(false)
    return new Promise((done) => (accept = done))
  }
  pairFrom(link)
  await settled()
  stopPairing()
  say({ state: 'waiting', code: '111111' })
  accept('mac')
  await settled()
  expect(now()).toEqual({ at: 'look' })
})

it('tries the same code again after the computer could not be reached', async () => {
  let tries = 0
  host.pair = async (_, say) => {
    if (++tries > 1) return 'mac'
    say({ state: 'failed', reason: 'signed_out' })
    return null
  }
  pairFrom(link)
  await settled()
  expect(now()).toEqual({ at: 'failed', why: 'signed_out' })
  pairAgain()
  await settled()
  expect(now()).toEqual({ at: 'done', hostId: 'mac' })
})
