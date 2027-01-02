import { requireNativeViewManager } from 'expo-modules-core'
import type { ReactNode } from 'react'
import {
  StyleSheet,
  View,
  type ColorValue,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native'
import { useTheme } from './theme'

interface PaneProps extends ViewProps {
  radius?: number
  blur?: number
  veil?: number
  dark?: boolean
  base?: ColorValue
}
const Pane = requireNativeViewManager<PaneProps>('KettuNative', 'Glass')
const Source = requireNativeViewManager<ViewProps>('KettuNative', 'GlassSource')

/** Glass blurs and bends what this holds, so the glass itself stays outside of it. */
export const GlassSource = ({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) => <Source style={[{ flex: 1 }, style]}>{children}</Source>

/** The same glass as on iOS, drawn by the app's own view since Android has none. */
export function Glass({ style, children, ...rest }: ViewProps) {
  const t = useTheme()
  const { borderRadius } = StyleSheet.flatten(style) ?? {}
  return (
    <View style={[{ boxShadow: t.glassShadow }, style]} {...rest}>
      <Pane
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        radius={typeof borderRadius === 'number' ? borderRadius : 0}
        blur={7}
        veil={t.dark ? 0.8 : 0.66}
        dark={t.dark}
        base={t.dark ? '#38383a' : t.bg}
      />
      {children}
    </View>
  )
}
