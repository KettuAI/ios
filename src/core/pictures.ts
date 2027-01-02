import * as ImageManipulator from 'expo-image-manipulator'
import * as ImagePicker from 'expo-image-picker'
import type { Attachment, UserContent } from '@shared/thread'
import { request } from './net/hosts'
import { fromBase64 } from './net/keys'

export interface Picked {
  uri: string
  base64: string
}
export type Source = 'photos' | 'camera'
/** No longer than a model looks at. */
const LONGEST = 1568

async function shrink(asset: ImagePicker.ImagePickerAsset): Promise<Picked> {
  const long = Math.max(asset.width, asset.height)
  const size = asset.width >= asset.height ? { width: LONGEST } : { height: LONGEST }
  const made = await ImageManipulator.manipulateAsync(
    asset.uri,
    long > LONGEST ? [{ resize: size }] : [],
    { base64: true, compress: 0.85, format: ImageManipulator.SaveFormat.JPEG },
  )
  return { uri: made.uri, base64: made.base64! }
}

/** Null when the app may not use the camera. */
export async function pickPictures(from: Source): Promise<Picked[] | null> {
  if (from === 'camera' && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return null
  const got =
    from === 'camera'
      ? await ImagePicker.launchCameraAsync({ quality: 1 })
      : await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: true,
          selectionLimit: 6,
          quality: 1,
        })
  return got.canceled ? [] : Promise.all(got.assets.map(shrink))
}

export async function upload(hostId: string, picture: Picked, n: number): Promise<UserContent> {
  const bytes = fromBase64(picture.base64)
  const attachment = await request<Attachment>(hostId, 'attachments.add', {
    source: { bytes: bytes.buffer, mimeType: 'image/jpeg', name: `Image ${n}.jpg` },
    thumb: null,
  })
  return { type: 'ref', ref: { kind: 'attachment', attachment } }
}
