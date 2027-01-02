import { useEffect, useState } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import type { BotView } from '@shared/bots'
import { botLine } from '@/core/sidebar'
import { useHostLists } from '@/core/net/lists'
import { BotFace, hueOf } from '@/design/BotFace'
import { T } from '@/design/parts'
import { Shade } from '@/design/Shade'
import { EASE, useTheme } from '@/design/theme'
import { navigation } from '../nav'
import { useEdges } from '../place'

const FACE = 68
/** How far below the bar what follows the head begins. */
export const BOT_HEAD = 127
const moves = { duration: 340, easing: Easing.bezier(...EASE) }

/** A Bot over its chat: its face, its name and what it does. Further down it draws up into the bar. */
export function BotHead({ hostId, bot, small }: { hostId: string; bot: BotView; small: boolean }) {
  const t = useTheme()
  const { bar } = useEdges()
  const line = botLine(hostId, bot, useHostLists(hostId))
  const hue = hueOf(bot.avatar)
  const [wide, setWide] = useState(0)
  const drawn = useSharedValue(small ? 1 : 0)
  useEffect(() => {
    drawn.value = withTiming(small ? 1 : 0, moves)
  }, [small, drawn])
  const ground = useAnimatedStyle(() => ({
    height: interpolate(drawn.value, [0, 1], [bar + 120, bar + 54]),
  }))
  const face = useAnimatedStyle(() => ({
    transform: [
      { translateX: drawn.value * -((wide * 0.87) / 2 + 4) },
      { translateY: drawn.value * -8 },
      { scale: 1 - drawn.value * 0.56 },
    ],
  }))
  const name = useAnimatedStyle(() => ({
    transform: [
      { translateX: drawn.value * 17 },
      { translateY: drawn.value * -57 },
      { scale: 1 - drawn.value * 0.13 },
    ],
  }))
  const under = useAnimatedStyle(() => ({
    opacity: 1 - drawn.value,
    transform: [{ translateY: drawn.value * -50 }],
  }))
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Animated.View pointerEvents="none" style={[styles.ground, ground]}>
        <Shade
          image={`radial-gradient(58% 74% at 50% 26%, ${hue}33, ${hue}00), linear-gradient(${t.bg} 84%, ${t.bg}00)`}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${bot.name}, ${line.text}`}
        onPress={() => navigation.navigate('Bot', { hostId, botId: bot.id })}
        style={[styles.head, { top: bar - 4 }, small && { height: 44 }]}
      >
        <Animated.View style={face}>
          <BotFace hostId={hostId} bot={bot} size={FACE} />
        </Animated.View>
        <Animated.View
          onLayout={(e) => setWide(e.nativeEvent.layout.width)}
          style={[styles.name, name]}
        >
          <T lines={1} style={{ fontSize: 20, lineHeight: 26, fontWeight: '600', color: t.ink }}>
            {bot.name}
          </T>
        </Animated.View>
        <Animated.View style={[styles.under, under]}>
          <T
            lines={1}
            style={{
              fontSize: 13.5,
              lineHeight: 18,
              color: line.state === 'waits' ? t.foxInk : t.ink2,
            }}
          >
            {line.text}
          </T>
        </Animated.View>
      </Pressable>
    </View>
  )
}

const styles = StyleSheet.create({
  ground: { position: 'absolute', left: 0, right: 0, top: 0 },
  head: {
    position: 'absolute',
    left: 84,
    right: 84,
    height: 118,
    alignItems: 'center',
  },
  name: { position: 'absolute', top: 70, maxWidth: '100%' },
  under: { position: 'absolute', top: 96, maxWidth: '100%' },
})
