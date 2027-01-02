import type { SharedValue } from 'react-native-reanimated'

/** HarmonyOS keeps the page sharp for now; the panel's own color covers it. */
export const Blur = (_: { amount: SharedValue<number> }) => null
export const blurs = false
