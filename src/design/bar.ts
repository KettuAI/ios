import { useNavigation } from '@react-navigation/native'
import type {
  NativeStackNavigationOptions,
  NativeStackNavigationProp,
} from '@react-navigation/native-stack'
import { useEffect } from 'react'
import { Platform } from 'react-native'

/** On HarmonyOS every page sets the words of the status bar again once it has come in. */
export const barStyle = (light: boolean): NativeStackNavigationOptions =>
  (Platform.OS as string) === 'harmony' ? { statusBarStyle: light ? 'light' : 'dark' } : {}

/** White words in the status bar over this page, or dark ones, beside the page's own StatusBar. */
export function useBar(light: boolean): void {
  const navigation = useNavigation<NativeStackNavigationProp<Record<string, object>>>()
  useEffect(() => navigation.setOptions(barStyle(light)), [navigation, light])
}
