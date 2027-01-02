import { Image } from 'expo-image'
import { useEffect, useState } from 'react'
import { Modal, Pressable, StyleSheet, View } from 'react-native'
import type { ContentRef } from '@shared/thread'
import { request } from '@/core/net/hosts'
import { toBase64 } from '@/core/net/keys'
import { Icon } from '@/design/Icon'
import { T } from '@/design/parts'
import { useTheme } from '@/design/theme'
import { t as say, type Text } from '@/i18n'
import { useAround } from './around'

const read = new Map<string, Promise<string | null>>()
const CHUNK = 0x6000
function encode(bytes: Uint8Array): string {
  let out = ''
  for (let i = 0; i < bytes.length; i += CHUNK) out += toBase64(bytes.subarray(i, i + CHUNK))
  return out
}
/** An image the computer keeps, by its hash; read once. */
function blob(hostId: string, sessionId: string, hash: string): Promise<string | null> {
  const known = read.get(hash)
  if (known) return known
  const reading = request<{ mimeType: string; bytes: ArrayBuffer }>(hostId, 'sessions.blob', {
    sessionId,
    hash,
  }).then(
    (r) => `data:${r.mimeType};base64,${encode(new Uint8Array(r.bytes))}`,
    () => {
      read.delete(hash)
      return null
    },
  )
  read.set(hash, reading)
  return reading
}
const hashOf = (ref: ContentRef) =>
  ref.kind === 'image' && 'blob' in ref
    ? ref.blob
    : ref.kind === 'attachment' && ref.attachment.type === 'image'
      ? ref.attachment.blob
      : null

function useSource(ref: ContentRef): string | null {
  const { hostId, sessionId } = useAround()
  const whole =
    ref.kind === 'image' && 'data' in ref ? `data:${ref.mimeType};base64,${ref.data}` : null
  const hash = hashOf(ref)
  const thumb = ref.kind === 'attachment' ? ref.attachment.thumb : null
  const [uri, setUri] = useState<string | null>(whole ?? thumb)
  useEffect(() => {
    if (whole || !hash) return setUri(whole ?? thumb)
    let live = true
    void blob(hostId, sessionId, hash).then((got) => live && got && setUri(got))
    return () => {
      live = false
    }
  }, [whole, thumb, hash, hostId, sessionId])
  return uri
}

const names: Record<string, Text> = {
  audio: 'Sound',
  video: 'Video',
  terminal: 'Terminal',
  page: 'Web page',
  device: 'Device',
}
function Item({ item, right }: { item: ContentRef; right?: boolean }) {
  const t = useTheme()
  const uri = useSource(item)
  const [open, setOpen] = useState(false)
  const side = { alignSelf: right ? 'flex-end' : 'flex-start' } as const
  if (item.kind === 'image' || (item.kind === 'attachment' && item.attachment.type === 'image'))
    return (
      <>
        <Pressable
          accessibilityRole="imagebutton"
          accessibilityLabel={say('Picture')}
          onPress={() => uri && setOpen(true)}
          style={side}
        >
          <Image
            source={uri ? { uri } : null}
            contentFit="cover"
            transition={120}
            style={[styles.image, { backgroundColor: t.sub, borderColor: t.line2 }]}
          />
        </Pressable>
        <Modal
          visible={open}
          animationType="fade"
          presentationStyle="overFullScreen"
          transparent
          onRequestClose={() => setOpen(false)}
        >
          <Pressable
            accessibilityLabel={say('Close')}
            onPress={() => setOpen(false)}
            style={styles.full}
          >
            <Image
              source={{ uri: uri ?? '' }}
              contentFit="contain"
              style={StyleSheet.absoluteFill}
            />
          </Pressable>
        </Modal>
      </>
    )
  const known = names[item.kind]
  const name =
    item.kind === 'attachment'
      ? item.attachment.name
      : 'name' in item && item.name
        ? item.name
        : 'label' in item
          ? String(item.label)
          : known
            ? say(known)
            : item.kind
  return (
    <View style={[styles.file, side, { backgroundColor: t.sub }]}>
      <Icon name={item.kind === 'link' ? 'link' : 'file'} size={15} color={t.ink2} />
      <T lines={1} style={{ flexShrink: 1, fontSize: 14, color: t.ink }}>
        {name}
      </T>
    </View>
  )
}

/** What came with a message or a reply besides its words. */
export function Refs({ refs, right }: { refs: ContentRef[]; right?: boolean }) {
  if (!refs.length) return null
  return (
    <View style={{ gap: 8 }}>
      {refs.map((ref, i) => (
        <Item key={i} item={ref} right={right} />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  image: { width: 190, height: 140, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth },
  full: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
  file: {
    maxWidth: '86%',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
  },
})
