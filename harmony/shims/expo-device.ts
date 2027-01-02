import { Platform } from 'react-native'
const c = Platform.constants as any
export const deviceName: string | null = null
export const modelName: string | null = c?.Model ?? 'HarmonyOS'
export const osName = 'HarmonyOS'
export const osVersion = String(Platform.Version ?? '')
