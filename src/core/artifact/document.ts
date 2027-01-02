import { blocks } from '../markdown'

/** `at` is where it begins in the document. */
export type DocumentPart = { at: number; heading?: boolean } & (
  | { type: 'text' | 'picture'; text: string }
  /** A picture that lies beside the document. */
  | { type: 'side'; path: string; alt: string }
)
const ALONE = /^!\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'(][^)]*)?\s*\)$/
const AWAY = /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i

/** A document's title, where it begins with one, and its parts, each drawn as a row of its own. */
export function cutDocument(source: string): { title: string | null; parts: DocumentPart[] } {
  // The lines between `---` at its very beginning say things about it and are no part of it.
  const text = source.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, '')
  const all = blocks(text)
  const title = /^#\s+([^\n]+?)\s*#*$/.exec(all[0]?.text ?? '')?.[1] ?? null
  const parts = (title === null ? all : all.slice(1)).map((part): DocumentPart => {
    const alone = ALONE.exec(part.text)
    if (alone && !AWAY.test(alone[2]!)) {
      let path = alone[2]!
      try {
        path = decodeURIComponent(path)
      } catch {
        // It is written as it is.
      }
      return { at: part.at, type: 'side', path: path.replace(/^\.\//, ''), alt: alone[1]! }
    }
    return {
      at: part.at,
      heading: part.text.startsWith('#'),
      type: part.block === 'picture' ? 'picture' : 'text',
      text: part.text,
    }
  })
  return { title, parts }
}
