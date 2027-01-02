import { Vibration } from 'react-native'

export enum ImpactFeedbackStyle {
  Light = 'light',
}
/** HarmonyOS has no lighter touch for an app than a short buzz. */
export const selectionAsync = async () => Vibration.vibrate(6)
export const impactAsync = async (_: ImpactFeedbackStyle) => Vibration.vibrate(12)
