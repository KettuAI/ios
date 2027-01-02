import { TurboModuleRegistry, type TurboModule } from 'react-native'

interface Random extends TurboModule {
  /** Fills the array itself. */
  random(room: Uint8Array): void
}
const native = TurboModuleRegistry.getEnforcing<Random>('KettuNative')

export function getRandomValues<T extends ArrayBufferView>(room: T): T {
  native.random(new Uint8Array(room.buffer as ArrayBuffer, room.byteOffset, room.byteLength))
  return room
}
