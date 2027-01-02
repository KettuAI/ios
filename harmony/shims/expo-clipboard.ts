import { TurboModuleRegistry, type TurboModule } from 'react-native'

interface Native extends TurboModule {
  setString(text: string): void
  getString(): Promise<string>
}
/** The clipboard React Native itself brings along. */
const native = TurboModuleRegistry.get<Native>('Clipboard')
export const setStringAsync = async (text: string) => {
  native?.setString(text)
  return !!native
}
export const getStringAsync = async () => (await native?.getString()) ?? ''
