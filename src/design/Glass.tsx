import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect'
import type { ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native'
import { useTheme } from './theme'

const liquid = isLiquidGlassAvailable()

/** What lies under the glass. iOS finds that by itself. */
export const GlassSource = ({
  children,
  style,
}: {
  children: ReactNode
  style?: StyleProp<ViewStyle>
}) => <View style={[{ flex: 1 }, style]}>{children}</View>

/** The system's Liquid Glass from iOS 26; before it, a nearly solid surface with the same edge and shadow. */
export function Glass({
  style,
  over,
  children,
  ...rest
}: ViewProps & {
  /** It lies on something with colors of its own, such as a page, and has to be read there too. */
  over?: boolean
}) {
  const t = useTheme()
  if (liquid)
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme={t.dark ? 'dark' : 'light'}
        tintColor={over ? (t.dark ? 'rgba(28,28,32,0.78)' : 'rgba(255,255,255,0.72)') : undefined}
        style={style}
        {...rest}
      >
        {children}
      </GlassView>
    )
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
