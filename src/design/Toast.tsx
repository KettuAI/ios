import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { create } from 'zustand'
import { Icon } from './Icon'
import { T } from './parts'
import { useTheme } from './theme'

const useToast = create<{ text: string; bad: boolean; id: number } | { id: 0 }>(() => ({ id: 0 }))
let count = 0
/** One line at the top that goes by itself: what happened, or what did not. */
export const toast = (text: string, bad = false) =>
  useToast.setState({ text, bad, id: ++count }, true)
/** For a request that fails: what was wanted, then why. */
export const failed = (what: string) => (error: unknown) =>
  toast(`${what} · ${(error as Error)?.message ?? error}`, true)

export function Toast() {
  const t = useTheme()
  const { top } = useSafeAreaInsets()
  const now = useToast()
  const shown = useSharedValue(0)
  useEffect(() => {
    if (!now.id) return
    shown.value = withTiming(1, { duration: 220 })
    const timer = setTimeout(() => (shown.value = withTiming(0, { duration: 260 })), 2600)
    return () => clearTimeout(timer)
  }, [now.id, shown])
  const comes = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: (shown.value - 1) * 24 }],
  }))
  if (!('text' in now)) return null
  return (
    <View pointerEvents="none" style={[styles.room, { top: Math.max(top, 12) + 4 }]}>
      <Animated.View
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: t.ink }, comes]}
      >
        <Icon name={now.bad ? 'alert' : 'check'} size={17} color={t.bg} />
        <T lines={2} style={{ flexShrink: 1, fontSize: 14.5, lineHeight: 20, color: t.bg }}>
          {now.text}
        </T>
      </Animated.View>
    </View>
  )
}
const styles = StyleSheet.create({
  room: { position: 'absolute', left: 24, right: 24, alignItems: 'center' },
  toast: {
    minHeight: 42,
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 21,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
})
