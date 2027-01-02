import { Linking } from 'react-native'
export const openAuthSessionAsync = async (url: string, _: string) => { await Linking.openURL(url); return { type: 'cancel' as const } }
