import * as Haptics from 'expo-haptics'
import { memo, type ReactNode } from 'react'
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated'
import { SvgXml } from 'react-native-svg'
import drawings from './drawings.json'
import marks from './marks.json'
import { heavy, plain, useTheme } from './theme'

/** A light tick, for a choice that took. */
export const tick = () => void Haptics.selectionAsync().catch(() => undefined)
/** An answer that was sent. */
export const thump = () =>
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined)

/** Text that sits in its line the same way on the three systems. */
export const T = ({
  style,
  lines,
  cut,
  selectable,
  children,
}: {
  style?: StyleProp<TextStyle>
  lines?: number
  /** Where it is cut when it is too long, if not at its end. */
  cut?: 'middle'
  selectable?: boolean
  children: ReactNode
}) => (
  <Text
    selectable={selectable}
    style={[plain, style, heavy(StyleSheet.flatten(style))]}
    {...(lines ? { numberOfLines: lines, ellipsizeMode: cut ?? 'tail' } : {})}
  >
    {children}
  </Text>
)

/** Something to press: it gives a little under the finger. */
export function Press({
  style,
  hold,
  dip = 0.96,
  children,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>
  /** How it stands among its neighbors, for one that grows with them. */
  hold?: StyleProp<ViewStyle>
  dip?: number
  children: ReactNode
}) {
  const down = useSharedValue(0)
  const moves = useAnimatedStyle(() => ({
    opacity: 1 - down.value * 0.28,
    transform: [{ scale: 1 - down.value * (1 - dip) }],
  }))
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={hold}
      onPressIn={(e) => {
        down.value = withTiming(1, { duration: 90 })
        rest.onPressIn?.(e)
      }}
      onPressOut={(e) => {
        down.value = withTiming(0, { duration: 220 })
        rest.onPressOut?.(e)
      }}
    >
      <Animated.View style={[style, moves]}>{children}</Animated.View>
    </Pressable>
  )
}
/** A row of a list, which takes a tint under the finger. */
export function RowPress({
  style,
  children,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>
  children: ReactNode
}) {
  const t = useTheme()
  return (
    <Pressable
      accessibilityRole="button"
      unstable_pressDelay={60}
      {...rest}
      style={({ pressed }) => [style, pressed && { backgroundColor: t.press }]}
    >
      {children}
    </Pressable>
  )
}

const art = marks as Record<string, string[]>
const drawn = new Map<string, string>()
/** An agent's own mark; one without a mark shows its initial. */
export const AgentMark = memo(function AgentMark({
  agentId,
  size,
}: {
  agentId: string
  size: number
}) {
  const t = useTheme()
  const harness = agentId.split('~', 1)[0]!
  const mark = art[harness] ?? (agentId.startsWith('plugin') ? art.plugin : undefined)
  if (!mark)
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size * 0.3,
          backgroundColor: t.sub2,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          allowFontScaling={false}
          style={{ fontSize: size * 0.55, fontWeight: '600', color: t.ink2 }}
        >
          {harness[0]?.toUpperCase()}
        </Text>
      </View>
    )
  const key = `${harness}/${t.dark}`
  let xml = drawn.get(key)
  if (!xml)
    drawn.set(key, (xml = (t.dark ? (mark[1] ?? mark[0]!) : mark[0]!).replaceAll('INK', t.ink)))
  return <SvgXml xml={xml} width={size} height={size} />
})
/** The same on a round plate, at the head of a row. */
export function AgentPlate({ agentId }: { agentId: string }) {
  const t = useTheme()
  return (
    <View style={[styles.plate, { backgroundColor: t.card, borderColor: t.line2 }]}>
      <AgentMark agentId={agentId} size={19} />
    </View>
  )
}

const { systems, ...pictures } = drawings
/** The fox, and the folders of projects, drawn as the desktop draws them. */
export const Drawing = memo(function Drawing({
  name,
  size,
}: {
  name: keyof typeof pictures
  size: number
}) {
  return <SvgXml xml={pictures[name]} width={size} height={size} />
})
/** The mark of the system a computer runs. */
export const SystemMark = memo(function SystemMark({
  platform,
  size,
  color,
}: {
  platform: string
  size: number
  color?: string
}) {
  const t = useTheme()
  const mark = platform === 'darwin' ? 'apple' : platform === 'win32' ? 'windows' : 'linux'
  return <SvgXml xml={systems[mark].replace('INK', color ?? t.ink)} width={size} height={size} />
})

const beat = { '50%': { opacity: 0.25 } }
/** Nine dots that beat while something works. */
export const Dots = memo(function Dots({ size = 15 }: { size?: number }) {
  const t = useTheme()
  const dot = { width: size / 5, height: size / 5, borderRadius: size / 10, backgroundColor: t.fox }
  return (
    <View
      style={{ width: size, height: size, flexDirection: 'row', justifyContent: 'space-between' }}
    >
      {[0, 200, 450].map((late) => (
        <Animated.View
          key={late}
          style={{
            justifyContent: 'space-between',
            animationName: beat,
            animationDuration: 1200,
            animationDelay: late,
            animationIterationCount: 'infinite',
          }}
        >
          <View style={dot} />
          <View style={dot} />
          <View style={dot} />
        </Animated.View>
      ))}
    </View>
  )
})
/** Blue for something new; orange, in a ring of its own, for what waits for the user. */
export function Dot({ kind = 'new' }: { kind?: 'new' | 'waits' | 'on' | 'off' }) {
  const t = useTheme()
  const color = { new: t.on, waits: t.fox, on: t.ok, off: t.ink3 }[kind]
  const dot = <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
  return kind === 'waits' ? (
    <View style={[styles.ring, { backgroundColor: t.foxRing }]}>{dot}</View>
  ) : (
    dot
  )
}

const styles = StyleSheet.create({
  plate: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ring: { width: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
})
