import { DIAL_TIMEOUT_MS, type Dial } from '@shared/remote/link'
import type { Transport } from '@shared/remote/transport'
import { native } from './native'

/** The listeners of each open connection, by its id. */
const open = new Map<number, (event: 'opened' | 'readable' | 'closed') => void>()
let next = 1
native?.addListener('tcp', ({ id, event }) => open.get(id)?.(event))

/** Dials a computer's direct port, which carries each message behind its length in two bytes. */
export const dialTcp =
  (host: string, port: number): Dial =>
  (signal) =>
    new Promise<Transport>((resolve, reject) => {
      if (!native) return reject(new Error('This build cannot connect directly'))
      const io = native
      const id = next++
      let state: 'opening' | 'open' | 'closed' = 'opening'
      let paused = false
      let rest: Uint8Array | null = null
      let listener: ((message: Uint8Array) => void) | null = null
      const waiting: Uint8Array[] = []
      const closed: (() => void)[] = []

      const deliver = () => {
        while (listener && !paused && waiting.length) listener(waiting.shift()!)
      }
      const read = () => {
        const got = io.tcpTake(id)
        let bytes = got
        if (rest) {
          bytes = new Uint8Array(rest.length + got.length)
          bytes.set(rest)
          bytes.set(got, rest.length)
        }
        let at = 0
        while (bytes.length - at >= 2) {
          const size = (bytes[at]! << 8) | bytes[at + 1]!
          if (bytes.length - at - 2 < size) break
          waiting.push(bytes.slice(at + 2, at + 2 + size))
          at += 2 + size
        }
        rest = at < bytes.length ? bytes.slice(at) : null
        deliver()
      }
      const end = () => {
        if (state === 'closed') return
        const was = state
        state = 'closed'
        clearTimeout(timer)
        signal?.removeEventListener('abort', abort)
        open.delete(id)
        io.tcpClose(id)
        if (was === 'opening') reject(new Error('The computer did not answer'))
        for (const notify of closed.splice(0)) notify()
      }
      const abort = () => {
        reject(new DOMException('The request was aborted', 'AbortError'))
        end()
      }
      const timer = setTimeout(end, DIAL_TIMEOUT_MS)
      const transport: Transport = {
        send: (message) => {
          if (state === 'open') io.tcpSend(id, message)
        },
        onMessage: (then) => {
          listener = then
          deliver()
        },
        onClose: (then) => {
          if (state === 'closed') queueMicrotask(then)
          else closed.push(then)
        },
        close: end,
        pause: () => {
          paused = true
        },
        resume: () => {
          paused = false
          deliver()
        },
        buffered: () => (state === 'open' ? io.tcpBuffered(id) : 0),
        drained: async (low = 0) => {
          while (state === 'open' && io.tcpBuffered(id) > low)
            await new Promise((then) => setTimeout(then, 4))
        },
      }
      if (signal?.aborted) return abort()
      signal?.addEventListener('abort', abort, { once: true })
      open.set(id, (event) => {
        if (event === 'readable') read()
        else if (event === 'closed') end()
        else {
          state = 'open'
          clearTimeout(timer)
          signal?.removeEventListener('abort', abort)
          resolve(transport)
        }
      })
      if (!io.tcpOpen(id, host, port)) end()
    })
