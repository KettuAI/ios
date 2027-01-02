import AsyncStorage from '@react-native-async-storage/async-storage'
import { useEffect, useRef, useState } from 'react'
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { EnrichedMarkdownText } from 'react-native-enriched-markdown'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Circle } from 'react-native-svg'
import { WebView } from 'react-native-webview'
import { deviceKey } from '@/core/net/identity'
import { native } from '@/core/net/native'
import { Glass, GlassSource } from '@/design/Glass'
import { Icon } from '@/design/Icon'
import { replyStyle } from '@/design/reply'
import { MONO, useTheme } from '@/design/theme'
import { currentPrimitives } from '@shared/remote/primitives'

/** What each check must end with; one that never answers stays open and is a failure too. */
const checks: Record<string, () => Promise<boolean>> = {
  'native module': async () => !!native,
  random: async () => crypto.getRandomValues(new Uint8Array(32)).some((byte) => byte !== 0),
  'AES-GCM': async () => {
    const key = crypto.getRandomValues(new Uint8Array(32)),
      nonce = new Uint8Array(12),
      plain = new Uint8Array([1, 2, 3]),
      ad = new Uint8Array(0)
    const aes = await currentPrimitives().aesGcm(key)
    return (await aes.open(nonce, await aes.seal(nonce, plain, ad), ad)).join() === '1,2,3'
  },
  deflate: async () => {
    const body = new Uint8Array(5000).fill(7)
    return (
      native?.inflate(native.deflate(body), 9000)?.length === 5000 &&
      native.inflate(native.deflate(body), 100) === null
    )
  },
  'device key': async () => (await deviceKey()) === (await deviceKey()),
  storage: async () => {
    await AsyncStorage.setItem('check', 'kept')
    return (await AsyncStorage.getItem('check')) === 'kept'
  },
  'web APIs': async () =>
    !!URL.parse('https://kettu.sh') &&
    !!AbortSignal.timeout(1000) &&
    new TextDecoder().decode(new TextEncoder().encode('狐')) === '狐',
}

const REPLY =
  'Reply with **bold**, `code` and $e^{i\\pi}+1=0$\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```ts\nconst fox = 1\n```'

/** Runs every native part once, to see on a system whether all of them are there. Opened with `-check`. */
export function SelfCheck() {
  const t = useTheme()
  const { top, bottom } = useSafeAreaInsets()
  const [done, setDone] = useState<Record<string, boolean | string>>({})
  const mark = useRef((name: string, ok: boolean | string) =>
    setDone((all) => ({ ...all, [name]: ok })),
  ).current
  const x = useSharedValue(0)
  const slides = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }))
  useEffect(() => {
    for (const [name, run] of Object.entries(checks))
      run().then(
        (ok) => mark(name, ok),
        (e) => mark(name, String(e)),
      )
    x.value = withTiming(60, { duration: 400 }, (ended) => runOnJS(mark)('animation', !!ended))
  }, [mark, x])
  const names = [...Object.keys(checks), 'animation', 'web view', 'layout']
  const passed = names.filter((n) => done[n] === true).length
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <GlassSource>
        <ScrollView
          contentContainerStyle={{
            padding: 18,
            paddingTop: top + 16,
            paddingBottom: bottom + 100,
            gap: 12,
          }}
          onLayout={() => mark('layout', true)}
        >
          <Text
            style={{ fontSize: 21, fontWeight: '600', color: t.ink }}
          >{`${Platform.OS} ${Platform.Version}: ${passed} / ${names.length}`}</Text>
          {names.map((name) => (
            <View key={name} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Icon
                name={done[name] === true ? 'check-circle' : 'cancel-circle'}
                size={18}
                color={done[name] === true ? t.ok : t.bad}
              />
              <Text
                style={{ flex: 1, color: t.ink2, fontFamily: MONO, fontSize: 13 }}
              >{`${name}${typeof done[name] === 'string' ? ` ${done[name]}` : ''}`}</Text>
            </View>
          ))}
          <EnrichedMarkdownText flavor="github" markdown={REPLY} markdownStyle={replyStyle(t)} />
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Svg width={40} height={40}>
              <Circle cx={20} cy={20} r={16} stroke={t.fox} strokeWidth={4} fill="none" />
            </Svg>
            <GestureDetector
              gesture={Gesture.Tap().onEnd(() => {
                x.value = withTiming(x.value ? 0 : 60)
              })}
            >
              <Animated.View
                style={[{ width: 40, height: 40, borderRadius: 12, backgroundColor: t.on }, slides]}
              />
            </GestureDetector>
          </View>
          <TextInput
            placeholder="Type here"
            placeholderTextColor={t.faint}
            style={{
              height: 44,
              borderRadius: 15,
              paddingHorizontal: 14,
              fontSize: 16,
              color: t.ink,
              backgroundColor: t.sub,
            }}
          />
          <WebView
            source={{
              html: '<body style="font:16px sans-serif">Drawn by the web view<script>ReactNativeWebView.postMessage("ok")</script>',
            }}
            style={{ height: 50, backgroundColor: t.sub }}
            onMessage={() => mark('web view', true)}
          />
        </ScrollView>
      </GlassSource>
      <Glass
        style={{
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: Math.max(bottom, 16) + 8,
          height: 56,
          borderRadius: 28,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 26,
        }}
      >
        {(['home', 'library', 'computer', 'send', 'stop-solid'] as const).map((name) => (
          <Icon key={name} name={name} size={23} color={t.ink} />
        ))}
      </Glass>
      <View style={[StyleSheet.absoluteFill, { pointerEvents: 'none' }]} />
    </View>
  )
}
