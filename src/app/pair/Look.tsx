import * as Clipboard from 'expo-clipboard'
import { useRef, useState } from 'react'
import {
  Linking,
  Platform,
  StatusBar,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Svg, { Path } from 'react-native-svg'
import { pairFrom, reads, usePairing } from '@/core/pairing'
import { Icon } from '@/design/Icon'
import { Press, T } from '@/design/parts'
import { Shade } from '@/design/Shade'
import { SheetHead, showSheet } from '@/design/Sheet'
import { MONO, Night, plain, useTheme } from '@/design/theme'
import { t as say } from '@/i18n'
import { Top } from '../Top'
import { Scanner, useCamera } from './Scanner'

const WHITE = '#ffffff'
/** The screen with a hole, and the four corners of that hole. */
function Finder({ x, y, size }: { x: number; y: number; size: number }) {
  const { width, height } = useWindowDimensions()
  const r = 36
  const arm = 20
  const far = (at: number) => at + size
  const hole = `M${x + r} ${y}H${far(x) - r}a${r} ${r} 0 0 1 ${r} ${r}V${far(y) - r}a${r} ${r} 0 0 1 ${-r} ${r}H${x + r}a${r} ${r} 0 0 1 ${-r} ${-r}V${y + r}a${r} ${r} 0 0 1 ${r} ${-r}z`
  const corners = [
    `M${x} ${y + r + arm}v${-arm}a${r} ${r} 0 0 1 ${r} ${-r}h${arm}`,
    `M${far(x) - r - arm} ${y}h${arm}a${r} ${r} 0 0 1 ${r} ${r}v${arm}`,
    `M${far(x)} ${far(y) - r - arm}v${arm}a${r} ${r} 0 0 1 ${-r} ${r}h${-arm}`,
    `M${x + r + arm} ${far(y)}h${-arm}a${r} ${r} 0 0 1 ${-r} ${-r}v${-arm}`,
  ]
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Path
        d={`M0 0H${width}V${height}H0z${hole}`}
        fill="#000000"
        fillOpacity={0.45}
        fillRule="evenodd"
      />
      {corners.map((d) => (
        <Path key={d} d={d} stroke={WHITE} strokeWidth={3} strokeLinecap="round" fill="none" />
      ))}
    </Svg>
  )
}

/** The camera, looking for the code on a computer. */
export function Look({ close }: { close: () => void }) {
  const { width, height } = useWindowDimensions()
  const { bottom } = useSafeAreaInsets()
  const camera = useCamera()
  const wrong = usePairing((s) => s.at === 'look' && !!s.wrong)
  const seen = useRef('')
  const size = Math.min(280, width - 100, height * 0.42)
  const x = (width - size) / 2
  const y = Math.round(height * 0.44 - size / 2)
  const words = wrong
    ? say('That isn’t a code of Kettu’s')
    : camera === 'denied'
      ? say('Kettu may not use the camera. Allow it in Settings, or enter the code.')
      : camera === 'none'
        ? say('Under “Add device” on the computer is also a code to type')
        : say('Point it at the code under “Add device” on the computer')
  return (
    <Night.Provider value={true}>
      <View style={styles.page}>
        <StatusBar barStyle="light-content" />
        <Shade
          image="radial-gradient(120% 70% at 30% 20%, #4b4f57, #22242a 60%, #131417)"
          style={StyleSheet.absoluteFill}
        />
        {camera === 'on' && (
          <Scanner
            onCode={(text) => {
              // The same code is read many times a second.
              if (seen.current === text) return
              seen.current = text
              pairFrom(text)
            }}
          />
        )}
        <Finder {...{ x, y, size }} />
        {camera === 'denied' && (
          <View style={[styles.within, { left: x, top: y, width: size, height: size }]}>
            <Press onPress={() => void Linking.openSettings()} style={styles.allow}>
              <T style={styles.allowText}>{say('Open Settings')}</T>
            </Press>
          </View>
        )}
        <T style={[styles.words, { top: y + size + 30 }]}>{words}</T>
        <Top
          left={[{ icon: 'close', name: 'Close', onPress: close }]}
          title={<T style={styles.title}>{say('Add a computer')}</T>}
        />
        <View style={[styles.foot, { bottom: Math.max(bottom + 12, 20) }]}>
          <Press
            dip={0.98}
            onPress={() => showSheet((done) => <Type close={done} />)}
            style={styles.type}
          >
            <Icon name="edit" size={19} color="#1f1f1f" />
            <T style={styles.typeText}>{say('Enter a code or link')}</T>
          </Press>
        </View>
      </View>
    </Night.Provider>
  )
}

/** For a code that cannot be scanned: typed, or pasted. */
function Type({ close }: { close: () => void }) {
  const t = useTheme()
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)
  const go = (given = text) => {
    if (!reads(given)) return setWrong(!!given.trim())
    close()
    pairFrom(given)
  }
  const paste = async () => {
    const copied = (await Clipboard.getStringAsync().catch(() => '')).trim()
    setText(copied)
    go(copied)
  }
  return (
    <>
      <SheetHead title={say('Enter a code or link')} close={close} />
      <T style={[styles.note, { color: t.ink2 }]}>
        {say('The code of 8 characters or the link that “Add device” or “kettu pair” shows.')}
      </T>
      <TextInput
        value={text}
        onChangeText={(next) => {
          setText(next)
          setWrong(false)
        }}
        autoFocus
        autoCorrect={false}
        autoCapitalize="characters"
        // Without this, Android's keyboards still guess at words.
        {...(Platform.OS === 'android' ? { keyboardType: 'visible-password' as const } : {})}
        returnKeyType="go"
        submitBehavior="submit"
        onSubmitEditing={() => go()}
        placeholder="K7M9-P4X2"
        placeholderTextColor={t.faint}
        selectionColor={t.blue}
        accessibilityLabel={say('Enter a code or link')}
        style={[styles.field, plain, { color: t.ink, backgroundColor: t.sub }]}
      />
      {wrong && (
        <T style={[styles.wrong, { color: t.badInk }]}>{say('That isn’t a code of Kettu’s')}</T>
      )}
      <View style={styles.two}>
        <Press
          hold={{ flex: 1 }}
          onPress={() => void paste()}
          style={[styles.half, { backgroundColor: t.sub }]}
        >
          <T style={[styles.halfText, { color: t.ink }]}>{say('Paste')}</T>
        </Press>
        <Press
          hold={{ flex: 1 }}
          disabled={!text.trim()}
          onPress={() => go()}
          style={[styles.half, { backgroundColor: t.blueBg }, !text.trim() && { opacity: 0.45 }]}
        >
          <T style={[styles.halfText, { color: t.blue }]}>{say('Connect')}</T>
        </Press>
      </View>
    </>
  )
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#131417' },
  within: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  allow: {
    height: 44,
    paddingHorizontal: 20,
    borderRadius: 22,
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  allowText: { fontSize: 15.5, fontWeight: '600', color: WHITE },
  words: {
    position: 'absolute',
    left: 32,
    right: 32,
    textAlign: 'center',
    fontSize: 16,
    lineHeight: 24,
    color: WHITE,
  },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '600', color: WHITE },
  foot: { position: 'absolute', left: 20, right: 20 },
  type: {
    height: 54,
    gap: 8,
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.95)',
  },
  typeText: { fontSize: 16, lineHeight: 22, fontWeight: '600', color: '#1f1f1f' },
  note: { paddingHorizontal: 22, paddingBottom: 14, fontSize: 15, lineHeight: 22 },
  field: {
    height: 54,
    marginHorizontal: 16,
    paddingHorizontal: 18,
    borderRadius: 18,
    borderCurve: 'continuous',
    fontFamily: MONO,
    fontSize: 17,
  },
  wrong: { paddingHorizontal: 22, paddingTop: 8, fontSize: 14, lineHeight: 20 },
  two: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 14 },
  half: { height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  halfText: { fontSize: 16, lineHeight: 22, fontWeight: '600' },
})
