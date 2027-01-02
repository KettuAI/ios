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
// HarmonyOS has none; what goes through it here is plain data.
if (!g.structuredClone)
  g.structuredClone = (value: unknown) =>
    value === undefined ? value : JSON.parse(JSON.stringify(value))
if (!String.prototype.toWellFormed)
  String.prototype.toWellFormed = function () {
    return this.replace(/[\ud800-\udbff][\udc00-\udfff]|[\ud800-\udfff]/g, (c) =>
      c.length === 2 ? c : '\ufffd',
    )
  }
if (!Array.prototype.toReversed)
  Array.prototype.toReversed = function () {
    return [...this].reverse()
  }
if (!Array.prototype.toSorted)
  Array.prototype.toSorted = function (by) {
    return [...this].sort(by)
  }
