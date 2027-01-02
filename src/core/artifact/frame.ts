import type { HostEvent } from '@shared/agent-host'
import {
  errorAnswer,
  isCapabilityKind,
  messageHeader,
  type RuntimeAnswer,
} from '@shared/artifact-capabilities'
import { onSaid } from '../net/ask'
import { request } from '../net/hosts'
import type { Version } from './files'

let count = 0
/** A page's way to the computer, for what it may use there: each of its messages goes as it is, and
 *  the computer alone says what the page gets. */
export function frameOf(
  { hostId, id, content }: Version,
  answer: (message: RuntimeAnswer) => void,
): { take: (message: unknown) => void; end: () => void } {
  const own = ++count
  const streams = new Set<string>()
  let frame: Promise<string> | undefined
  const open = () =>
    (frame ??= request<{ path: string }>(hostId, 'artifacts.openFrame', { id }).then(
      ({ path }) => path,
      (error) => {
        frame = undefined
        throw error
      },
    ))
  const say = async (message: unknown, stream?: string, again = true): Promise<RuntimeAnswer> => {
    try {
      const path = await open()
      return await request(hostId, 'artifacts.frameRuntime', {
        path,
        message,
        ...(stream && { stream }),
      })
    } catch (error) {
      // The computer forgets a frame with the connection that opened it.
      if (again && (error as { code?: string }).code === 'not_found') {
        frame = undefined
        return say(message, stream, false)
      }
      return errorAnswer(messageHeader(message), 'failed', 'The computer did not answer.')
    }
  }
  const off = onSaid(hostId, 'artifacts.runtime', (event) => {
    const { stream, answer: said } = event as Extract<HostEvent, { type: 'artifacts.runtime' }>
    if (streams.has(stream)) answer(said)
  })
  return {
    take(message) {
      const { kind, cap } = (message ?? {}) as { kind?: unknown; cap?: unknown }
      if (!isCapabilityKind(kind)) return
      const header = messageHeader(message)
      const stream = `${own}:${header.id}`
      if (kind === 'cancel') {
        if (streams.delete(stream)) void say(message, stream)
        return
      }
      // What a page reads beyond itself could leave through an address it may load from.
      if (!content.strict && (cap === 'files' || cap === 'sample'))
        return answer(
          kind === 'use'
            ? { ...header, ok: true, value: null }
            : errorAnswer(header, 'not_allowed', 'This page may not read beyond itself.'),
        )
      if (kind !== 'stream') return void say(message).then(answer)
      streams.add(stream)
      void say(message, stream).then((last) => {
        if (streams.delete(stream)) answer(last)
      })
    },
    end() {
      off()
      streams.clear()
      void frame
        ?.then((path) => request(hostId, 'artifacts.closeFrame', { path }))
        .catch(() => undefined)
    },
  }
}
