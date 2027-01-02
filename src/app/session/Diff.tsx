import { memo } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import type { DiffLine } from '@/core/tools'
import { T } from '@/design/parts'
import { MONO, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'

const MOST = 400
/** A change as lines that scroll sideways together. */
export const Diff = memo(function Diff({ lines }: { lines: DiffLine[] }) {
  const t = useTheme()
  const back = { '+': t.okBg, '-': t.badBg, ' ': 'transparent', '…': t.sub2 }
  const sign = { '+': t.ok, '-': t.bad, ' ': t.ink3, '…': t.ink3 }
  return (
    <ScrollView horizontal nestedScrollEnabled contentContainerStyle={styles.wide}>
      <View style={styles.wide}>
        {lines.slice(0, MOST).map((l, i) => (
          <T
            key={i}
            style={[
              styles.line,
              { color: l.sign === ' ' ? t.ink2 : t.ink, backgroundColor: back[l.sign] },
            ]}
          >
            <T style={{ color: sign[l.sign] }}>{l.sign === '-' ? '−' : l.sign}</T> {l.text}
          </T>
        ))}
        {lines.length > MOST && (
          <T style={[styles.line, { color: t.ink3 }]}>
            {say('{n|more line|more lines}', { n: lines.length - MOST })}
          </T>
        )}
      </View>
    </ScrollView>
  )
})
const styles = StyleSheet.create({
  wide: { minWidth: '100%' },
  line: { fontFamily: MONO, fontSize: 12, lineHeight: 21, paddingHorizontal: 14 },
})
