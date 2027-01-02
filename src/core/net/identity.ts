import { importedKeyPair } from './keys'
import * as SecureStore from 'expo-secure-store'
import type { KeyPair } from '@shared/remote/noise'

const KEY = 'kettu.device-key'
let held: Promise<KeyPair> | null = null

/** This phone's own key, made once and kept in the keychain; computers know the phone by it. */
export function deviceKey(): Promise<KeyPair> {
  return (held ??= (async () => {
    const kept = await SecureStore.getItemAsync(KEY)
    if (kept) return importedKeyPair(kept)
    const made = crypto.getRandomValues(new Uint8Array(32))
    const text = btoa(String.fromCharCode(...made))
    await SecureStore.setItemAsync(KEY, text, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    })
    return importedKeyPair(text)
  })())
}
