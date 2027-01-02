import { currentPrimitives } from '@shared/remote/primitives'
import type { KeyPair } from '@shared/remote/noise'

export const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
export const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
export const importedKeyPair = (text: string): Promise<KeyPair> =>
  currentPrimitives().importKeyPair(fromBase64(text), false) as Promise<KeyPair>
