import { getRandomValues } from 'expo-crypto'

const g = globalThis as any
if (!g.crypto) g.crypto = {}
if (!g.crypto.getRandomValues) g.crypto.getRandomValues = getRandomValues

if (!g.DOMException) {
  g.DOMException = class DOMException extends Error {
    constructor(message = '', name = 'Error') {
      super(message)
      this.name = name
    }
  }
}
if (!g.AbortSignal.timeout) {
  g.AbortSignal.timeout = (ms: number) => {
    const controller = new AbortController()
    setTimeout(
      () => controller.abort(new g.DOMException('The request timed out', 'TimeoutError')),
      ms,
    )
    return controller.signal
  }
}
if (!g.URL.parse) {
  g.URL.parse = (url: string, base?: string) => {
    try {
      return new g.URL(url, base)
    } catch {
      return null
    }
  }
}
if (!g.performance?.now) g.performance = { ...g.performance, now: () => Date.now() }
