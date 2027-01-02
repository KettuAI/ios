import type { ReactElement, ReactNode } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { Icon, type IconName } from './Icon'
import { Press, RowPress, T } from './parts'
import { useTheme } from './theme'

/** What the card under it holds. */
export function Cap({ children, end }: { children: ReactNode; end?: ReactNode }) {
  const t = useTheme()
  return (
    <View style={styles.cap}>
      <T style={[styles.small, { flex: 1, color: t.ink2 }]}>{children}</T>
      {end}
    </View>
  )
}
/** A line under a card that says more about it. */
export function Foot({ children }: { children: ReactNode }) {
  const t = useTheme()
  return <T style={[styles.small, styles.foot, { color: t.ink3 }]}>{children}</T>
}
export function Card({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const t = useTheme()
  return (
    <View style={[styles.card, { backgroundColor: t.card, borderColor: t.line }, style]}>
      {children}
    </View>
  )
}

interface RowProps {
  /** An icon by its name, or a mark of its own. */
  icon?: IconName | ReactElement | false | null
  name: ReactNode
  note?: ReactNode
  /** What it is set to or how many there are, at its end. */
  value?: ReactNode
  /** Something of its own at the end, such as a switch or a button, in place of the arrow. */
  end?: ReactNode
  /** The first of its card has no line above. */
  first?: boolean
  kind?: 'bad' | 'blue'
  /** Opens nothing more, so it has no arrow. */
  plain?: boolean
  lines?: number
  onPress?: () => void
  onLongPress?: () => void
}
/** One line of a card. */
export function Row({
  icon,
  name,
  note,
  value,
  end,
  first,
  kind,
  plain,
  lines = 1,
  onPress,
  onLongPress,
}: RowProps) {
  const t = useTheme()
  const color = kind === 'bad' ? t.badInk : kind === 'blue' ? t.blue : t.ink
  const body = (
    <>
      {!first && <View style={[styles.rule, { left: icon ? 50 : 16, backgroundColor: t.line }]} />}
      {typeof icon === 'string' ? (
        <Icon name={icon as IconName} size={21} color={kind ? color : t.ink2} />
      ) : (
        icon
      )}
      <View style={{ flex: 1 }}>
        {typeof name === 'string' ? (
          <T lines={lines} style={[styles.name, { color }]}>
            {name}
          </T>
        ) : (
          name
        )}
        {typeof note === 'string' ? (
          <T lines={2} style={{ fontSize: 13, lineHeight: 18, color: t.ink2 }}>
            {note}
          </T>
        ) : (
          note
        )}
      </View>
      {value !== undefined &&
        (typeof value === 'string' ? (
          <T lines={1} style={[styles.value, { color: t.ink3 }]}>
            {value}
          </T>
        ) : (
          value
        ))}
      {end ??
        (onPress && !plain && (
          <View style={styles.chevron}>
            <Icon name="chevron-right" size={17} color={t.ink3} />
          </View>
        ))}
    </>
  )
  return onPress || onLongPress ? (
    <RowPress onPress={onPress} onLongPress={onLongPress} style={styles.row}>
      {body}
    </RowPress>
  ) : (
    <View style={styles.row}>{body}</View>
  )
}

/** A small button at the end of a row. */
export function Small({
  name,
  main = true,
  off,
  onPress,
}: {
  name: string
  main?: boolean
  off?: boolean
  onPress: () => void
}) {
  const t = useTheme()
  return (
    <Press
      disabled={off}
      hitSlop={6}
      onPress={onPress}
      style={[
        styles.button,
        { backgroundColor: main ? t.blueBg : t.sub2 },
        off && { opacity: 0.45 },
      ]}
    >
      <T lines={1} style={[styles.does, { color: main ? t.blue : t.ink }]}>
        {name}
      </T>
    </Press>
  )
}

const styles = StyleSheet.create({
  cap: { paddingHorizontal: 32, paddingBottom: 7, gap: 8, flexDirection: 'row' },
  small: { fontSize: 13.5, lineHeight: 18 },
  foot: { marginTop: -12, paddingHorizontal: 32, paddingBottom: 20 },
  card: {
    marginHorizontal: 16,
    marginBottom: 20,
    borderRadius: 20,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: {
    minHeight: 50,
    gap: 13,
    paddingVertical: 8,
    paddingLeft: 16,
    paddingRight: 14,
    flexDirection: 'row',
    alignItems: 'center',
  },
  rule: { position: 'absolute', right: 0, top: 0, height: StyleSheet.hairlineWidth },
  name: { fontSize: 16, lineHeight: 22 },
  value: { maxWidth: '55%', fontSize: 15, lineHeight: 20, fontVariant: ['tabular-nums'] },
  chevron: { marginLeft: -9, marginRight: -3 },
  button: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  does: { fontSize: 14, lineHeight: 19, fontWeight: '600' },
})
