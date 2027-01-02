import { Image } from 'expo-image'
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { WebView } from 'react-native-webview'
import { create } from 'zustand'
import { replySvgPaletteVars, resolveReplyDiagramTheme } from '@shared/diagram/reply-palette'
import { fenced } from '@/core/markdown'
import { painter } from '@/core/net/native'
import { Icon } from '@/design/Icon'
import { Press, T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { Zoomed } from '@/design/Zoomed'
import { t as say } from '@/i18n'

// Mermaid diagrams and SVGs are drawn as images by one web page nobody sees, so a conversation
// itself only ever scrolls pictures.

interface Drawn {
  uri?: string
  width: number
  height: number
  error?: string
}
interface Job {
  id: number
  kind: 'mermaid' | 'svg'
  source: string
  dark: boolean
}
const usePictures = create<{ drawn: Record<string, Drawn>; wanted: boolean }>(() => ({
  drawn: {},
  wanted: false,
}))
const keyOf = (kind: string, source: string, dark: boolean) =>
  `${kind}/${dark ? 'd' : 'l'}/${source}`
const jobs = new Map<number, Job>()
const asked = new Set<string>()
let page: ((job: Job) => void) | null = null
let count = 0

function ask(kind: Job['kind'], source: string, dark: boolean): void {
  const key = keyOf(kind, source, dark)
  if (asked.has(key)) return
  asked.add(key)
  const job = { id: ++count, kind, source, dark }
  jobs.set(job.id, job)
  if (page) page(job)
  else usePictures.setState({ wanted: true })
}

const light = {
  background: '#FFFFFF',
  mainBkg: '#FFFFFF',
  primaryColor: '#EEF4FE',
  secondaryColor: '#FFFFFF',
  tertiaryColor: '#F7F8FA',
  primaryBorderColor: '#ADC9F7',
  secondaryBorderColor: '#D5DAE3',
  tertiaryBorderColor: '#D5DAE3',
  nodeBorder: '#D5DAE3',
  clusterBkg: '#F7F8FA',
  clusterBorder: '#D5DAE3',
  primaryTextColor: '#164999',
  secondaryTextColor: '#1F1F1F',
  tertiaryTextColor: '#1F1F1F',
  textColor: '#1F1F1F',
  titleColor: '#1F1F1F',
  edgeLabelBackground: '#FFFFFF',
  lineColor: '#9CA5B4',
  fontFamily: '-apple-system, system-ui, sans-serif',
  fontSize: '13px',
}
const dark: typeof light = {
  ...light,
  background: '#141416',
  mainBkg: '#202026',
  primaryColor: '#1B2538',
  secondaryColor: '#202026',
  tertiaryColor: '#1A1B20',
  primaryBorderColor: '#324D78',
  secondaryBorderColor: '#34363F',
  tertiaryBorderColor: '#34363F',
  nodeBorder: '#34363F',
  clusterBkg: '#1A1B20',
  clusterBorder: '#34363F',
  primaryTextColor: '#9BC0FB',
  secondaryTextColor: '#E9E9EA',
  tertiaryTextColor: '#E9E9EA',
  textColor: '#E9E9EA',
  titleColor: '#E9E9EA',
  edgeLabelBackground: '#141416',
  lineColor: '#626977',
}
const inks = (job: Job) =>
  job.kind === 'svg'
    ? replySvgPaletteVars(resolveReplyDiagramTheme(job.dark))
    : job.dark
      ? dark
      : light

/** The page that draws; it loads with the first picture. */
export function Painter() {
  const wanted = usePictures((s) => s.wanted)
  const web = useRef<WebView<object>>(null)
  const [run, setRun] = useState(0)
  const [uri] = useState(painter)
  useEffect(() => () => void (page = null), [])
  if (!wanted || !uri) return null
  const again = () => {
    page = null
    setRun((n) => n + 1)
  }
  const send = (job: Job) => {
    const given = [job.id, job.kind, job.source, inks(job)].map((v) => JSON.stringify(v))
    web.current?.injectJavaScript(`paint(${given.join(', ')}); true`)
  }
  return (
    <View pointerEvents="none" style={styles.hidden}>
      <WebView
        key={run}
        ref={web}
        source={{ uri }}
        originWhitelist={['file://*', 'resource://*']}
        allowingReadAccessToURL={uri.slice(0, uri.lastIndexOf('/') + 1)}
        onContentProcessDidTerminate={again}
        onRenderProcessGone={again}
        onMessage={(e) => {
          const said = JSON.parse(e.nativeEvent.data) as Drawn & { ready?: true; id: number }
          if (said.ready) {
            page = send
            for (const job of jobs.values()) send(job)
            return
          }
          const job = jobs.get(said.id)
          if (!job) return
          jobs.delete(said.id)
          const { uri, width, height, error } = said
          const key = keyOf(job.kind, job.source, job.dark)
          usePictures.setState((s) => ({
            drawn: { ...s.drawn, [key]: { uri, width, height, error } },
          }))
        }}
      />
    </View>
  )
}

/** A picture drawn from its source, once it is. */
export function useDrawn(kind: Job['kind'], source: string | null | undefined): Drawn | undefined {
  const t = useTheme()
  const made = usePictures((s) => (source ? s.drawn[keyOf(kind, source, t.dark)] : undefined))
  useEffect(() => {
    if (source) ask(kind, source, t.dark)
  }, [kind, source, t.dark])
  return made
}

/** A picture over the whole screen, zoomed with two fingers. */
export function Large({
  uri,
  width,
  height,
  close,
}: {
  uri: string
  width: number
  height: number
  close: () => void
}) {
  const t = useTheme()
  const { top } = useSafeAreaInsets()
  const size = useWindowDimensions()
  const fit = Math.min((size.width - 24) / width, (size.height - 200) / height)
  return (
    <Modal visible animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, paddingTop: top, backgroundColor: t.bg }}>
        <Zoomed>
          <Image
            source={{ uri }}
            style={{ width: width * fit, height: height * fit }}
            contentFit="contain"
          />
        </Zoomed>
        <Press
          accessibilityLabel={say('Close')}
          onPress={close}
          style={[styles.close, { backgroundColor: t.sub }]}
        >
          <Icon name="close" size={20} color={t.ink} />
        </Press>
      </View>
    </Modal>
  )
}

export const Picture = memo(function Picture({
  markdown,
  fallback,
}: {
  markdown: string
  fallback: ReactNode
}) {
  const t = useTheme()
  const size = useWindowDimensions()
  const { word, source } = fenced(markdown)
  const made = useDrawn(/^svg/i.test(word) ? 'svg' : 'mermaid', source)
  const [open, setOpen] = useState(false)
  if (made?.error || !painter()) return fallback
  if (!made?.uri)
    return (
      <View style={[styles.wait, { backgroundColor: t.sub }]}>
        <T style={{ fontSize: 13, color: t.ink3 }}>{say('Drawing')}</T>
      </View>
    )
  const { uri, width, height } = made
  const room = Math.min(1, (size.width - 36) / width)
  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={say('Picture')}
        onPress={() => setOpen(true)}
        style={{ alignItems: 'center' }}
      >
        <Image
          source={{ uri }}
          style={{ width: width * room, height: height * room }}
          contentFit="contain"
        />
      </Pressable>
      {open && <Large uri={uri} width={width} height={height} close={() => setOpen(false)} />}
    </>
  )
})

const styles = StyleSheet.create({
  hidden: { position: 'absolute', left: -900, top: 0, width: 800, height: 600 },
  wait: { height: 120, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  close: {
    position: 'absolute',
    right: 16,
    bottom: 40,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
