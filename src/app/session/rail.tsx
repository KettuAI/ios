import type { ReactNode } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Press } from '@/design/parts'
import { useTheme } from '@/design/theme'

/** A drawer in two: what there is down the left, and beside it the one looked at. */
export function Railed({ rail, children }: { rail?: ReactNode; children: ReactNode }) {
  const t = useTheme()
  const { bottom } = useSafeAreaInsets()
  return (
    <View style={styles.panel}>
      {rail && (
        <View style={styles.rail}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: 3, paddingTop: 16, paddingBottom: 10 }}
          >
            {rail}
          </ScrollView>
        </View>
      )}
      <View
        style={[
          styles.page,
          { borderColor: t.line2, paddingBottom: bottom },
          !rail && { borderLeftWidth: 0 },
        ]}
      >
        {children}
      </View>
    </View>
  )
}

/** One of them: a mark on a plate while it is looked at, a bar at the edge while it is in use. */
export function Slot({
  name,
  looked,
  using,
  faint,
  dot,
  badge,
  onPress,
  children,
}: {
  name: string
  looked: boolean
  using: boolean
  faint?: boolean
  /** At its upper corner: something about it wants a look. */
  dot?: string
  /** At its lower corner: which of several alike it is. */
  badge?: string
  onPress: () => void
  children: ReactNode
}) {
  const t = useTheme()
  return (
    <Press
      accessibilityLabel={name}
      accessibilityState={{ selected: looked }}
      onPress={onPress}
      style={styles.slot}
    >
      {using && <View style={[styles.using, { backgroundColor: t.blue }]} />}
      <View style={styles.plate}>
        {/* Its color is always there: Android forgets round corners on a ground that comes later. */}
        <View style={[styles.ground, { backgroundColor: t.selected, opacity: looked ? 1 : 0 }]} />
        <View style={faint && { opacity: 0.4 }}>{children}</View>
        {badge && (
          <View
            style={[
              styles.badge,
              { right: 7, bottom: 8, backgroundColor: badge, borderColor: t.sheet },
            ]}
          />
        )}
        {dot && (
          <View
            style={[styles.badge, { right: 5, top: 6, backgroundColor: dot, borderColor: t.sheet }]}
          />
        )}
      </View>
    </Press>
  )
}

const styles = StyleSheet.create({
  panel: { flex: 1, flexDirection: 'row' },
  rail: { width: 54 },
  slot: { width: 54, height: 44, alignItems: 'center', justifyContent: 'center' },
  plate: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  ground: { ...StyleSheet.absoluteFill, borderRadius: 12, borderCurve: 'continuous' },
  using: {
    position: 'absolute',
    left: 0,
    top: 13,
    width: 3,
    height: 18,
    borderTopRightRadius: 2,
    borderBottomRightRadius: 2,
  },
  badge: { position: 'absolute', width: 10, height: 10, borderRadius: 5, borderWidth: 1.5 },
  page: { flex: 1, paddingTop: 15, borderLeftWidth: StyleSheet.hairlineWidth },
})
/** The head, the foot and the rows are of one size in every such drawer. */
export const railed = StyleSheet.create({
  head: {
    minHeight: 40,
    gap: 4,
    paddingHorizontal: 13,
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  line: { gap: 6, flexDirection: 'row', alignItems: 'center' },
  name: { fontSize: 15, lineHeight: 19, fontWeight: '600' },
  foot: {
    height: 44,
    paddingHorizontal: 13,
    justifyContent: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
  },
})
