import { TurboModuleRegistry, type TurboModule } from 'react-native'

/** The module in native/entry/src/main/cpp/kettu, under the name it has in the other apps. */
export const requireOptionalNativeModule = (name: string) => TurboModuleRegistry.get<TurboModule>(name)
