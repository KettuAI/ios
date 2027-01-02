import { ARTIFACT_TYPES, CONTENT_ENTRIES, type ArtifactTypeName } from '@shared/artifact-types'
import type { ArtifactContent, ArtifactSummary } from '@shared/artifacts'
import { toDataUrl } from '@shared/inline-html'
import { ask } from '../net/ask'

export type Kind = ArtifactTypeName | 'page' | 'canvas'
export const KINDS: Kind[] = ['page', 'document', 'canvas', 'slides', 'sheet', 'diagram']
export const kindOf = (a: Pick<ArtifactSummary, 'type' | 'canvas' | 'pages'>): Kind =>
  a.type ?? (a.canvas || a.pages >= 2 ? 'canvas' : 'page')
/** The app has a viewer for each, so a computer gives them as what they are. */
export const TYPES: string[] = [...ARTIFACT_TYPES]

/** An artifact's version, and where it is. */
export interface Version {
  hostId: string
  id: string
  content: ArtifactContent
}
interface File {
  type: string
  bytes: Uint8Array
}

const MOST = 48 * 1024 * 1024
let held = 0
const files = new Map<string, File>()
const coming = new Map<string, Promise<File | null>>()
function keep(key: string, file: File): void {
  files.set(key, file)
  held += file.bytes.length
  for (const [old, { bytes }] of files) {
    if (held <= MOST || old === key) break
    files.delete(old)
    held -= bytes.length
  }
}
/** One file of a version; a version never changes, so each is asked for once. Null for one it has not. */
export function fileOf({ hostId, id, content }: Version, path: string): Promise<File | null> {
  const info = content.files.find((f) => f.path === path)
  if (!info) return Promise.resolve(null)
  const key = `${hostId} ${info.hash ?? `${id}@${content.version}/${path}`}`
  const has = files.get(key)
  if (has) {
    files.delete(key)
    files.set(key, has)
    return Promise.resolve(has)
  }
  let asked = coming.get(key)
  if (!asked) {
    asked = ask(hostId, 'artifacts.file', { id, version: content.version, path })
      .then(({ type, bytes }) => {
        const file = { type: type || info.type, bytes: new Uint8Array(bytes) }
        keep(key, file)
        return file
      })
      .finally(() => coming.delete(key))
    coming.set(key, asked)
  }
  return asked
}
export const textOf = async (version: Version, path: string): Promise<string | null> => {
  const file = await fileOf(version, path)
  return file && new TextDecoder().decode(file.bytes)
}
export const dataUrlOf = async (version: Version, path: string): Promise<string | null> => {
  const file = await fileOf(version, path)
  return file && toDataUrl(file.bytes, file.type)
}
/** What an artifact made from a type holds. */
export const entryOf = (version: Version): Promise<string | null> =>
  textOf(version, CONTENT_ENTRIES[version.content.type!.name])
