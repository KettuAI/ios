import * as Device from 'expo-device'
import { version } from '../../../package.json'
import { Platform } from 'react-native'
import type { Hello } from '@shared/remote/protocol'

export const APP_VERSION = version
/** What the computer's list of devices calls this phone. */
export const deviceName = (Device.deviceName ?? Device.modelName ?? 'Phone').slice(0, 64)
export const model = Device.modelName ?? 'Phone'
export const client: Hello['client'] = {
  kind: Platform.OS === 'android' ? 'android' : 'ios',
  version: APP_VERSION,
  platform: `${Device.osName ?? Platform.OS} ${Device.osVersion ?? ''}`.trim(),
}
