import { requireNativeView } from 'expo'
import { StyleSheet, type ViewProps } from 'react-native'
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated'
import { useTheme } from './theme'

const Native = Animated.createAnimatedComponent(
  requireNativeView<ViewProps & { amount?: number; dark?: boolean }>('KettuNative', 'Blur'),
)

/** Puts the page under it out of focus, by a share from 0 to 1. */
export function Blur({ amount }: { amount: SharedValue<number> }) {
  const t = useTheme()
  const props = useAnimatedProps(() => ({ amount: amount.value }))
  return (
    <Native
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      dark={t.dark}
      animatedProps={props}
    />
  )
}
export const blurs = true
