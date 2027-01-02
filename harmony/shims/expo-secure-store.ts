import { TurboModuleRegistry, type TurboModule } from 'react-native'

interface Secrets extends TurboModule {
  secret(name: string): string | null
  keepSecret(name: string, value: string): void
  dropSecret(name: string): void
}
const native = TurboModuleRegistry.getEnforcing<Secrets>('KettuNative')

export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 0
export const getItemAsync = async (name: string) => native.secret(name)
export const setItemAsync = async (name: string, value: string, _options?: object) => native.keepSecret(name, value)
export const deleteItemAsync = async (name: string) => native.dropSecret(name)
