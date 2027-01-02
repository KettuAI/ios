import { requireNativeView } from 'expo'
import { Platform, StyleSheet, type ColorValue, type ViewProps } from 'react-native'
import Animated, { useAnimatedProps, type SharedValue } from 'react-native-reanimated'
import { useTheme } from './theme'

const Native = Animated.createAnimatedComponent(
  requireNativeView<ViewProps & { flat?: boolean; blur?: number; base?: ColorValue }>(
    'KettuNative',
    'Glass',
  ),
)

/** Android blurs from 12 on; where it does not, what lies over a page has to hide it. */
export const blurs = Platform.OS === 'android' && Platform.Version >= 31

/** Puts the page under it, a `GlassSource`, out of focus by a share from 0 to 1. */
export function Blur({ amount }: { amount: SharedValue<number> }) {
  const t = useTheme()
  const props = useAnimatedProps(() => ({ blur: amount.value * 22 }))
  return (
    <Native
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      flat
      base={t.bg}
      animatedProps={props}
    />
  )
}
