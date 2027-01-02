import type { DriveMessage, Pin } from '@shared/artifact-runtime/page-messages'
import * as Browser from 'expo-web-browser'
import { useEffect, useMemo, useRef, useState } from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { WebView, type WebViewMessageEvent } from 'react-native-webview'
import { toDataUrl } from '@shared/inline-html'
import { tell, type FromPage, type ToPage } from '@/core/artifact/bridge'
import { fileOf, type Version } from '@/core/artifact/files'
import { frameOf } from '@/core/artifact/frame'
import { pageHtml } from '@/core/artifact/page'
import { Big, T } from '@/design/parts'
import { SheetHead, showSheet } from '@/design/Sheet'
import { MONO, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { Nothing } from '../Page'

/** What the user points at in a page, as the page says. */
/** Numbers and addresses stay text. Android takes nothing but a list. */
const NO_MARKS: 'none'[] = ['none']

export interface Pick {
  path: string
  /** Where its tag begins in the file; null for what a script made. */
  src: number | null
  tag: string
  text: string
  point?: { x: number; y: number }
}
const text = (value: unknown, most: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : ''
const share = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1
/** A page can say anything here, so each part is checked. */
function picked(value: unknown, path: string): Pick | null {
  const it = (value ?? {}) as Record<string, any>
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(it.tag)) return null
  return {
    path,
    src: Number.isSafeInteger(it.src) && it.src >= 0 ? it.src : null,
    tag: it.tag,
    text: text(it.text, 120),
    ...(share(it.point?.x) && share(it.point?.y) && { point: { x: it.point.x, y: it.point.y } }),
  }
}
const CHANNEL = 'kettu-app'

let asking = false
function askOpen(url: string): void {
  if (asking) return
  asking = true
  setTimeout(() => (asking = false), 1500)
  showSheet((close) => <Leave url={url} close={close} />)
}
function Leave({ url, close }: { url: string; close: () => void }) {
  const t = useTheme()
  return (
    <>
      <SheetHead title={say('Open this address?')} close={close} />
      <T lines={4} style={[styles.address, { color: t.ink2 }]}>
        {url}
      </T>
      <View style={styles.foot}>
        <Big
          fill
          main
          icon="globe"
          name={say('Open')}
          onPress={() => {
            close()
            setTimeout(() => void Browser.openBrowserAsync(url), 300)
          }}
        />
      </View>
    </>
  )
}

/** A page of an artifact, shut off from the app: it loads only from the places an artifact may,
 *  keeps nothing, and cannot go anywhere else. */
export function Web({
  version,
  path = 'index.html',
  html,
  width,
  picks,
  pins,
  still,
  onPick,
  onPin,
  style,
}: {
  version: Version
  path?: string
  html?: string
  /** It is laid out this wide and fitted to its room. */
  width?: number
  /** A tap points at something instead of using the page. */
  picks?: boolean
  pins?: Pin[]
  /** It takes no touch. */
  still?: boolean
  onPick?: (pick: Pick) => void
  onPin?: (n: number) => void
  style?: StyleProp<ViewStyle>
}) {
  const t = useTheme()
  const view = useRef<WebView<object>>(null)
  const [page, setPage] = useState<{ html?: string; failed?: string }>({})
  const [drawn, setDrawn] = useState(false)
  const [at, setAt] = useState(path)
  const [turn, setTurn] = useState(0)
  useEffect(() => setAt(path), [path])
  useEffect(() => {
    let here = true
    setPage({})
    setDrawn(false)
    pageHtml(version, { path: at, html, width }).then(
      (made) => here && setPage({ html: made }),
      (error) => here && setPage({ failed: (error as Error)?.message ?? String(error) }),
    )
    return () => void (here = false)
  }, [version, at, html, width, turn])
  const give = (message: ToPage) => view.current?.injectJavaScript(tell(message))
  const drive = (message: DriveMessage) => give({ of: 'drive', message })

  const frame = useMemo(
    () => frameOf(version, (message) => give({ of: 'run', message })),
    [version],
  )
  useEffect(() => frame.end, [frame])
  useEffect(() => {
    if (!drawn || (!onPick && !pins)) return
    drive({
      v: 1,
      kind: 'select-mode',
      mode: picks ? 'comment' : null,
      channel: CHANNEL,
      accent: t.on,
      pinColors: { ink: t.on, text: '#ffffff', ground: '#ffffff', done: '#8a8a8f' },
    })
    drive({ v: 1, kind: 'select-pins', pins: pins ?? [] })
  }, [drawn, picks, pins, t])

  const hear = ({ nativeEvent }: WebViewMessageEvent) => {
    let said: FromPage
    try {
      said = JSON.parse(nativeEvent.data)
    } catch {
      return
    }
    if (said?.of === 'file') {
      const { id, path: wanted } = said.message ?? {}
      if (typeof id !== 'number' || typeof wanted !== 'string') return
      fileOf(version, wanted).then(
        (file) =>
          give({
            of: 'file',
            id,
            ...(file && { type: file.type, bytes: toDataUrl(file.bytes, '').split(',')[1]! }),
          }),
        () => give({ of: 'file', id }),
      )
    } else if (said?.of === 'run') {
      const message = said.message as Record<string, any> | null
      if (message?.kind !== 'select') return frame.take(message)
      if (typeof message.pin === 'number') onPin?.(message.pin)
      else if (picks && message.selection) {
        const pick = picked(message.selection, at)
        if (pick) onPick?.(pick)
      }
    } else if (said?.of === 'page') {
      const { kettuSandbox: what, path: next } = said.message ?? {}
      // Marks are put at what stands in the page, so all of it has to be there.
      if (what === 'loaded') setDrawn(true)
      // A link from one page of the artifact to another.
      else if (what === 'navigate' && version.content.files.some((f) => f.path === next))
        setAt(next!)
    }
  }
  const first = useRef(true)
  useEffect(() => void (first.current = true), [page.html])
  return (
    <View pointerEvents={still ? 'none' : 'auto'} style={[{ flex: 1 }, style]}>
      {page.html !== undefined ? (
        <WebView<object>
          ref={view}
          key={turn}
          source={{ html: page.html }}
          originWhitelist={['*']}
          incognito
          cacheEnabled={false}
          domStorageEnabled={false}
          sharedCookiesEnabled={false}
          thirdPartyCookiesEnabled={false}
          allowFileAccess={false}
          allowsInlineMediaPlayback
          allowsLinkPreview={false}
          geolocationEnabled={false}
          javaScriptCanOpenWindowsAutomatically={false}
          setSupportMultipleWindows={false}
          automaticallyAdjustContentInsets={false}
          contentInsetAdjustmentBehavior="never"
          dataDetectorTypes={NO_MARKS}
          textZoom={100}
          webviewDebuggingEnabled={__DEV__}
          onMessage={hear}
          onContentProcessDidTerminate={() => setTurn((n) => n + 1)}
          onRenderProcessGone={() => setTurn((n) => n + 1)}
          onShouldStartLoadWithRequest={({ url, isTopFrame }) => {
            if (isTopFrame === false) return true
            if (first.current && /^(about:|data:)/.test(url)) {
              first.current = false
              return true
            }
            // The page itself never leaves. An address opens in the browser once the user says so.
            if (/^https?:/.test(url)) askOpen(url)
            return false
          }}
          style={styles.view}
        />
      ) : (
        <Nothing
          state={page.failed ? 'failed' : 'reading'}
          words={`${say('This page did not open')} · ${page.failed}`}
          again={() => setTurn((n) => n + 1)}
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  view: { flex: 1, backgroundColor: 'transparent' },
  address: {
    paddingHorizontal: 22,
    paddingBottom: 16,
    fontFamily: MONO,
    fontSize: 13.5,
    lineHeight: 20,
  },
  foot: { paddingHorizontal: 16, flexDirection: 'row' },
})
