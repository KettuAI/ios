import { useMemo } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { kindOf } from '@/core/artifact/files'
import { keyOf, sorted } from '@/core/artifact/lists'
import { usePrefs } from '@/core/prefs'
import { Cap, Card, Row } from '@/design/Group'
import { Press, T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { Facts, openArtifact, useArtifacts } from '../artifact/Gallery'
import { KindPicture } from '../artifact/Kind'
import { navigation } from '../nav'
import { useEdges } from '../place'

/** What was made, what runs by itself, and what can be added. */
export function Library() {
  const t = useTheme()
  const { top, bottom } = useEdges()
  const { all } = useArtifacts()
  const opened = usePrefs((s) => s.opened)
  const newest = useMemo(() => sorted(all, 'opened', opened).slice(0, 2), [all, opened])
  return (
    <ScrollView
      contentContainerStyle={{ paddingTop: top, paddingBottom: bottom }}
      showsVerticalScrollIndicator={false}
    >
      <Cap
        end={
          all.length > 0 && (
            <Press hitSlop={10} onPress={() => navigation.navigate('Artifacts')}>
              <T style={{ fontSize: 13.5, lineHeight: 18, color: t.blue }}>{say('All')}</T>
            </Press>
          )
        }
      >
        {say('Artifacts')}
        {all.length > 0 && ` ${all.length}`}
      </Cap>
      {newest.length ? (
        <View style={styles.pair}>
          {newest.map((a) => (
            <Press
              key={keyOf(a)}
              dip={0.98}
              hold={{ flex: 1 }}
              onPress={() => openArtifact(a)}
              style={[styles.made, { backgroundColor: t.card, borderColor: t.line }]}
            >
              <T lines={1} style={[styles.name, { color: t.ink }]}>
                {a.title}
              </T>
              <Facts artifact={a} />
              <KindPicture kind={kindOf(a)} width={144} style={styles.picture} />
            </Press>
          ))}
          {newest.length === 1 && <View style={{ flex: 1 }} />}
        </View>
      ) : (
        <Card>
          <Row
            first
            icon="file-01"
            name={say('Nothing made yet')}
            note={say('Pages, documents and slides that agents make show here')}
          />
        </Card>
      )}
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  pair: { gap: 10, paddingHorizontal: 16, paddingBottom: 18, flexDirection: 'row' },
  made: {
    padding: 12,
    paddingHorizontal: 8,
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: StyleSheet.hairlineWidth,
  },
  name: { marginHorizontal: 4, fontSize: 14.5, lineHeight: 20, fontWeight: '500' },
  picture: { height: 88, marginTop: 9, marginHorizontal: 4, borderRadius: 12 },
})
