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
import { Icon, type IconName } from './Icon'
import { heavy, plain, SERIF, useTheme } from './theme'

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

const HAN = /([\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]+)/
/** The serif for a text it has the letters of, for one that stands alone. */
export const SERIFS = (text: string): TextStyle =>
  HAN.test(text) ? {} : { fontFamily: SERIF, fontWeight: 'normal' }
/** A heading in the serif. That font has no Chinese, which stays in the system's own. */
export function Heading({ style, children }: { style?: StyleProp<TextStyle>; children: string }) {
  const t = useTheme()
  return (
    <T style={[styles.heading, { color: t.ink }, style]}>
      {children.split(HAN).map((part, i) =>
        i % 2 || !part ? (
          part
        ) : (
          <Text key={i} style={{ fontFamily: SERIF, fontWeight: 'normal' }}>
            {part}
          </Text>
        ),
      )}
    </T>
  )
}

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
  // One that cannot be pressed now is given faint, and stays so.
  const own = StyleSheet.flatten(style)?.opacity
  const full = typeof own === 'number' ? own : 1
  const moves = useAnimatedStyle(() => ({
    opacity: full * (1 - down.value * 0.28),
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
/** What a page is there to do, along its bottom; without `main`, the way out of it. */
export function Big({
  name,
  icon,
  main,
  off,
  fill,
  onPress,
}: {
  name: string
  icon?: IconName
  main?: boolean
  off?: boolean
  /** It takes its share of the row it stands in. */
  fill?: boolean
  onPress: () => void
}) {
  const t = useTheme()
  const color = main ? t.blue : t.ink
  return (
    <Press
      dip={0.98}
      hold={fill && { flex: 1 }}
      disabled={off}
      accessibilityState={{ disabled: !!off }}
      onPress={onPress}
      style={[styles.big, { backgroundColor: main ? t.blueBg : t.sub }, off && { opacity: 0.45 }]}
    >
      {icon && <Icon name={icon} size={19} color={color} />}
      <T lines={1} style={{ fontSize: 17, lineHeight: 24, fontWeight: '600', color }}>
        {name}
      </T>
    </Press>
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
  heading: { fontSize: 28, lineHeight: 37, fontWeight: '600', textAlign: 'center' },
  big: {
    height: 54,
    gap: 8,
    paddingHorizontal: 20,
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
