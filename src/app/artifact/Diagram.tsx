import type { Diagram as Content } from '@shared/diagram/format'
import { parseDiagram } from '@shared/diagram/format'
import { DARK_PALETTE, LIGHT_PALETTE } from '@shared/diagram/palette'
import { diagramSvg } from '@shared/diagram/svg'
import { placeDiagram } from '@shared/diagram/update'
import { useEffect, useMemo, useState } from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { SvgXml } from 'react-native-svg'
import { WebView } from 'react-native-webview'
import { entryOf, TYPES, type Version } from '@/core/artifact/files'
import { ask } from '@/core/net/ask'
import { Glass } from '@/design/Glass'
import { Press, T, tick } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { Nothing } from '../Page'
import { useEdges } from '../place'

function read(text: string): Content | null {
  const result = parseDiagram(text)
  return 'diagram' in result ? placeDiagram(result.diagram) : null
}
const drawn = (diagram: Content, page: string | undefined, dark: boolean) => {
  const of = diagram.pages.find((p) => p.id === page) ?? diagram.pages[0]
  return of ? diagramSvg(of, dark ? DARK_PALETTE : LIGHT_PALETTE).svg : ''
}
/** A diagram that stands in a document or on a slide, as it is now. */
export function DiagramOf({
  version: { hostId },
  id,
  page,
}: {
  version: Version
  id: string
  page?: string
}) {
  const t = useTheme()
  const [diagram, setDiagram] = useState<Content | null | undefined>()
  useEffect(() => {
    let here = true
    void (async () => {
      const content = await ask(hostId, 'artifacts.read', { id, types: TYPES })
      const text = content.type?.name === 'diagram' && (await entryOf({ hostId, id, content }))
      if (here) setDiagram(text ? read(text) : null)
    })().catch(() => here && setDiagram(null))
    return () => void (here = false)
  }, [hostId, id])
  return (
    <View style={[styles.room, { backgroundColor: diagram ? undefined : t.sub }]}>
      {diagram ? (
        <SvgXml xml={drawn(diagram, page, t.dark)} width="100%" height="100%" />
      ) : (
        diagram === null && (
          <T style={{ fontSize: 13, color: t.ink3 }}>{say('This diagram is not there')}</T>
        )
      )}
    </View>
  )
}

/** A diagram to look at: one page at a time, drawn large and zoomed with two fingers. */
export function Diagram({ text }: { text: string }) {
  const t = useTheme()
  const { top } = useEdges()
  const { bottom } = useSafeAreaInsets()
  const diagram = useMemo(() => read(text), [text])
  const [page, setPage] = useState<string>()
  // A web page keeps its lines sharp however far it is zoomed.
  const html = useMemo(() => {
    if (!diagram) return ''
    const pad = `${top}px 16px ${bottom + 90}px`
    return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,minimum-scale=1,maximum-scale=8"><style>html,body{margin:0;height:100%;background:${t.bg}}body{box-sizing:border-box;padding:${pad};display:flex}svg{margin:auto;width:100%;height:100%}</style>${drawn(diagram, page, t.dark)}`
  }, [diagram, page, t, top, bottom])
  if (!diagram) return <Nothing state="empty" words={say('This diagram could not be read')} />
  const now = diagram.pages.find((p) => p.id === page) ?? diagram.pages[0]
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <WebView<object>
        source={{ html }}
        originWhitelist={['about:*']}
        javaScriptEnabled={false}
        incognito
        bounces={false}
        setBuiltInZoomControls
        setDisplayZoomControls={false}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        style={{ flex: 1, backgroundColor: t.bg }}
      />
      {diagram.pages.length > 1 && (
        <View pointerEvents="box-none" style={[styles.foot, { top: top + 4 }]}>
          <Glass over style={styles.tabs}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {diagram.pages.map((p) => (
                <Press
                  key={p.id}
                  accessibilityState={{ selected: p === now }}
                  onPress={() => (tick(), setPage(p.id))}
                  style={[styles.tab, p === now && { backgroundColor: t.selected }]}
                >
                  <T
                    style={{
                      fontSize: 14,
                      lineHeight: 20,
                      fontWeight: p === now ? '600' : undefined,
                      color: p === now ? t.ink : t.ink2,
                    }}
                  >
                    {p.name}
                  </T>
                </Press>
              ))}
            </ScrollView>
          </Glass>
        </View>
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  room: { flex: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  foot: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  tabs: { maxWidth: '100%', height: 42, padding: 4, borderRadius: 21 },
  tab: { height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center' },
})
