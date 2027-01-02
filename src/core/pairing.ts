import { create } from 'zustand'
import type { PairFailure } from '@shared/remote/pair'
import {
  normalizeShortPairingCode,
  parseBrowserPairingLink,
  type PairingPayload,
} from '@shared/remote/pairing'
import { redeemShortPairingCode } from '@shared/remote/short-pairing'
import { pairWith, type Problem } from './net/hosts'

/** Why it came to nothing: what the computer or the relay said, or a short code that led nowhere. */
export type Why = PairFailure | Problem | 'too_often' | 'offline' | 'broke'
export type Pairing =
  /** Waiting for a code; `wrong` when the last one was not one of Kettu's. */
  | { at: 'look'; wrong?: boolean }
  | { at: 'connecting' }
  /** Someone at the computer is asked; both show the same code. */
  | { at: 'waiting'; code?: string }
  | { at: 'failed'; why: Why; words?: string }
  | { at: 'done'; hostId: string }
export const usePairing = create<Pairing>(() => ({ at: 'look' }))
const go = (next: Pairing) => usePairing.setState(next, true)

/** The link a pairing came from, when the app was opened with it. */
export const linkOf = (url: string): string | null =>
  parseBrowserPairingLink(url.trim()) ? url.trim() : null
/** Whether a text can be paired with at all: a link, or a code of eight characters. */
export const reads = (text: string) => !!linkOf(text) || !!normalizeShortPairingCode(text)

const misses = {
  invalid: 'void',
  not_found: 'void',
  rate_limited: 'too_often',
  unreachable: 'offline',
} as const
let running: AbortController | null = null
let last: PairingPayload | null = null

async function pairBy(payload: PairingPayload, { signal }: AbortController): Promise<void> {
  last = payload
  const hostId = await pairWith(
    payload,
    (next) => {
      if (signal.aborted) return
      if (next.state === 'failed') go({ at: 'failed', why: next.reason })
      else if (next.state === 'waiting') go({ at: 'waiting', code: next.code })
      else go({ at: 'connecting' })
    },
    signal,
  )
  if (hostId && !signal.aborted) go({ at: 'done', hostId })
}
async function attempt(work: (run: AbortController) => Promise<void>): Promise<void> {
  running?.abort()
  const run = (running = new AbortController())
  go({ at: 'connecting' })
  try {
    await work(run)
  } catch (error) {
    if (!run.signal.aborted)
      go({ at: 'failed', why: 'broke', words: (error as Error)?.message ?? String(error) })
  }
}

/** Pairs with the computer a scanned, typed or opened text stands for. */
export function pairFrom(text: string): void {
  const payload = parseBrowserPairingLink(text.trim())
  const code = payload ? null : normalizeShortPairingCode(text)
  if (!payload && !code) return go({ at: 'look', wrong: true })
  void attempt(async (run) => {
    if (payload) return pairBy(payload, run)
    const { signal } = run
    const got = await redeemShortPairingCode({ code: code!, signal })
    if (signal.aborted) return
    const found = got.ok ? parseBrowserPairingLink(got.link) : null
    if (found) return pairBy(found, run)
    go({ at: 'failed', why: got.ok ? 'void' : misses[got.reason] })
  })
}
/** The same code once more, such as after signing in. */
export function pairAgain(): void {
  const payload = last
  if (payload) void attempt((run) => pairBy(payload, run))
  else go({ at: 'look' })
}
/** Back to waiting for a code, whatever was going on. */
export function stopPairing(): void {
  running?.abort()
  running = null
  go({ at: 'look' })
}
