import * as SecureStore from 'expo-secure-store'
import { useEffect, useState } from 'react'
import { deviceId } from '@shared/remote/device'
import type { KeyPair } from '@shared/remote/noise'
import { importedKeyPair } from './keys'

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

/** What computers call this phone among their devices. */
export const myDevice = () => deviceKey().then(({ publicKey }) => deviceId(publicKey))
export function useMine(): string | undefined {
  const [mine, setMine] = useState<string>()
  useEffect(() => void myDevice().then(setMine), [])
  return mine
}
