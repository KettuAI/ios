import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'
import { Glass } from '@/design/Glass'
import { Icon, type IconName } from '@/design/Icon'
import { T } from '@/design/parts'
import { Shade } from '@/design/Shade'
import { useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'
import { useEdges } from './place'

/** What a page scrolls under: its own color, gone just below the buttons. Lies with the page, under the glass. */
export function Head({ ground }: { ground?: 'bg' | 'page' }) {
  const t = useTheme()
  const { top } = useEdges()
  const color = t[ground ?? 'bg']
  return (
    <Shade
      image={`linear-gradient(${color} 78%, ${color}00)`}
      style={[styles.head, { height: top }]}
    />
  )
}

export interface TopAction {
  icon: IconName
  name: Text
  onPress: () => void
  /** A dot for something that waits behind it; blue where nobody has to hurry. */
  dot?: boolean | 'blue'
  /** How much waits behind it, beside the picture of a single button. */
  count?: number
}
/** One or two buttons in one piece of glass. */
export function GlassButtons({ actions }: { actions: TopAction[] }) {
  const t = useTheme()
  const one = actions.length === 1
  const counts = one && !!actions[0]!.count
  return (
    <Glass style={[styles.glass, counts ? styles.counts : one ? styles.one : styles.more]}>
      {actions.map(({ icon, name, onPress, dot, count }) => (
        <Pressable
          key={name}
          accessibilityRole="button"
          accessibilityLabel={say(name)}
          onPress={onPress}
          style={({ pressed }) => [
            counts ? styles.wide : one ? styles.round : styles.half,
            pressed && styles.pressed,
          ]}
        >
          <Icon name={icon} size={22} color={t.ink} />
          {!!count && (
            <T style={{ fontSize: 16, lineHeight: 22, fontWeight: '600', color: t.foxInk }}>
              {count}
            </T>
          )}
          {dot && (
            <View
              style={[
                styles.dot,
                dot === 'blue'
                  ? { backgroundColor: t.on }
                  : { backgroundColor: t.fox, boxShadow: `0 0 0 3px ${t.foxRing}` },
              ]}
            />
          )}
        </Pressable>
      ))}
    </Glass>
  )
}

/** The bar over a page: buttons at both ends and, between them, what the page is called. */
export function Top({
  left,
  right,
  title,
}: {
  left: TopAction[]
  right?: TopAction[]
  title?: ReactNode
}) {
  const t = useTheme()
  const { bar } = useEdges()
  return (
    <View pointerEvents="box-none" style={[styles.bar, { top: bar }]}>
      <View
        pointerEvents="box-none"
        style={[styles.title, (right?.length ?? 0) < 2 && left.length < 2 && styles.roomy]}
      >
        {typeof title === 'string' ? (
          <T lines={1} style={[styles.name, { color: t.ink }]}>
            {title}
          </T>
        ) : (
          title
        )}
      </View>
      <GlassButtons actions={left} />
      <View pointerEvents="none" style={{ flex: 1 }} />
      {right && <GlassButtons actions={right} />}
    </View>
  )
}

const styles = StyleSheet.create({
  head: { position: 'absolute', top: 0, left: 0, right: 0 },
  bar: { position: 'absolute', left: 16, right: 16, height: 44, flexDirection: 'row' },
  title: {
    ...StyleSheet.absoluteFill,
    paddingHorizontal: 100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roomy: { paddingHorizontal: 64 },
  name: { fontSize: 17, lineHeight: 22, fontWeight: '600' },
  glass: { height: 44, borderRadius: 22, flexDirection: 'row' },
  one: { width: 44 },
  more: { paddingHorizontal: 3 },
  counts: { minWidth: 44 },
  wide: {
    height: 44,
    gap: 3,
    paddingLeft: 9,
    paddingRight: 13,
    flexDirection: 'row',
    alignItems: 'center',
  },
  round: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  half: { width: 42, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.5 },
  dot: { position: 'absolute', right: 9, top: 10, width: 8, height: 8, borderRadius: 4 },
})
