import type { ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native'
import { useTheme } from './theme'

export const GlassSource = ({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) => <View style={[{ flex: 1 }, style]}>{children}</View>

/** Nearly solid, with the edge and shadow of the glass on the other systems. */
export function Glass({ style, children, ...rest }: ViewProps) {
  const t = useTheme()
  const { borderRadius } = StyleSheet.flatten(style) ?? {}
  return (
    <View style={[{ boxShadow: t.glassShadow }, style]} {...rest}>
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius,
            backgroundColor: t.dark ? 'rgba(44,44,48,0.96)' : 'rgba(255,255,255,0.95)',
          },
          { borderWidth: StyleSheet.hairlineWidth, borderColor: t.glassLine },
        ]}
      />
      {children}
    </View>
  )
}
