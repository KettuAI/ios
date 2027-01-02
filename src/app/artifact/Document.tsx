import { LegendList } from '@legendapp/list/react-native'
import { useMemo } from 'react'
import { useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { cutDocument, type DocumentPart } from '@/core/artifact/document'
import type { Version } from '@/core/artifact/files'
import { Heading, T } from '@/design/parts'
import { documentStyle } from '@/design/reply'
import { useTheme } from '@/design/theme'
import { useEdges } from '../place'
import { AroundContext } from '../session/around'
import { Picture } from '../session/Picture'
import { Reply } from '../session/Rows'
import { Side } from './Side'

const SIDE = 24
/** A document, read as one page at the width of the screen. */
export function Document({ version, text, by }: { version: Version; text: string; by?: string }) {
  const t = useTheme()
  const { top } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const width = Math.min(useWindowDimensions().width, 720) - 2 * SIDE
  const { title, parts } = useMemo(() => cutDocument(text), [text])
  const draw = ({ item }: { item: DocumentPart }) => {
    const gap = { marginTop: item.heading ? 24 : 13 }
    return (
      <View style={gap}>
        {item.type === 'side' ? (
          <Side version={version} path={item.path} alt={item.alt} width={width} />
        ) : item.type === 'picture' ? (
          <Picture
            markdown={item.text}
            fallback={<Reply markdown={item.text} style={documentStyle} />}
          />
        ) : (
          <Reply markdown={item.text} style={documentStyle} />
        )}
      </View>
    )
  }
  const around = useMemo(
    () => ({ hostId: version.hostId, sessionId: '', live: false }),
    [version.hostId],
  )
  return (
    <AroundContext.Provider value={around}>
      <LegendList
        data={parts}
        keyExtractor={(part) => String(part.at)}
        renderItem={draw}
        estimatedItemSize={90}
        drawDistance={900}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          width: '100%',
          maxWidth: 720,
          alignSelf: 'center',
          paddingTop: top + 8,
          paddingBottom: bottom + 96,
          paddingHorizontal: SIDE,
        }}
        ListHeaderComponent={
          <View>
            {!!title && <Heading style={{ textAlign: 'left' }}>{title}</Heading>}
            {!!by && <T style={{ fontSize: 13.5, lineHeight: 20, color: t.ink2 }}>{by}</T>}
          </View>
        }
        style={{ flex: 1 }}
      />
    </AroundContext.Provider>
  )
}
