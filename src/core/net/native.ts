import { requireOptionalNativeModule } from 'expo'
import { Platform } from 'react-native'
import { deflateSync, Inflate } from 'fflate'
import { setCompression, type Compression } from '@shared/remote/channel'
import { noblePrimitives } from '@shared/remote/noble-primitives'
import { setPrimitives } from '@shared/remote/primitives'

interface Native {
  seal(key: Uint8Array, nonce: Uint8Array, ad: Uint8Array, plain: Uint8Array): Uint8Array
  open(key: Uint8Array, nonce: Uint8Array, ad: Uint8Array, sealed: Uint8Array): Uint8Array
  deflate(body: Uint8Array): Uint8Array
  inflate(body: Uint8Array, limit: number): Uint8Array | null
  painter(): string | null
  /** Android only. */
  launched?(name: string): string | null
  tcpOpen(id: number, host: string, port: number): boolean
  tcpSend(id: number, message: Uint8Array): void
  tcpTake(id: number): Uint8Array
  tcpBuffered(id: number): number
  tcpClose(id: number): void
  addListener(
    name: 'tcp',
    listener: (event: { id: number; event: 'opened' | 'readable' | 'closed' }) => void,
  ): { remove(): void }
}
export const native = requireOptionalNativeModule<Native>('KettuNative')
/** The page that draws diagrams as pictures, which each platform keeps among its own files. */
export const painter = (): string | null =>
  (Platform.OS as string) === 'harmony'
    ? 'resource://rawfile/Render/paint.html'
    : (native?.painter() ?? null)
export const cryptoKind = !native
  ? 'JavaScript'
  : Platform.OS === 'ios'
    ? 'CryptoKit'
    : 'javax.crypto'

const none = new Uint8Array(0)
if (native) {
  setPrimitives({
    ...noblePrimitives,
    aesGcm: async (key) => {
      const raw = key.slice()
      return {
        seal: async (nonce, plain, ad) =>
          native.seal(raw, nonce, ad ?? none, plain) as Uint8Array<ArrayBuffer>,
        open: async (nonce, sealed, ad) =>
          native.open(raw, nonce, ad ?? none, sealed) as Uint8Array<ArrayBuffer>,
      }
    },
  })
} else setPrimitives(noblePrimitives)

/** The same in JavaScript, for a build without the module. */
const plain: Compression = {
  deflate: async (body) => deflateSync(body),
  inflate: async (body, limit) => {
    const parts: Uint8Array[] = []
    let size = 0
    const reader = new Inflate((chunk) => {
      size += chunk.length
      if (size <= limit) parts.push(chunk)
    })
    reader.push(body, true)
    if (size > limit) return null
    const out = new Uint8Array(size)
    let at = 0
    for (const part of parts) {
      out.set(part, at)
      at += part.length
    }
    return out
  },
}
setCompression(
  native
    ? {
        deflate: async (b) => native.deflate(b),
        inflate: async (b, limit) => native.inflate(b, limit),
      }
    : plain,
)
